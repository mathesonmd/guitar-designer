-- VECTRIC LUA SCRIPT
-- Black Chapel Guitar: turns a cutting plan from the Black Chapel Guitar Designer into an Aspire job.
-- Black Chapel Studios, blackchapelstudios.com
--
-- It makes a job the size of the blank (two sided when the body is cut from both faces), draws every shape on a
-- layer of its own, adds the contours as a 3D component, and makes the toolpaths in the order they are cut.
-- The bits, with their feeds, speeds and depths per pass, are picked from your own tool database.
--
-- It is provided as it is, with no warranty. Preview every toolpath and check it before you cut.

require "strict"

local VERSION = "1"
local TITLE = "Black Chapel Guitar"
local REGISTRY = "BlackChapelGuitar"

-- the plan as it was read, and how many job units there are in a millimeter
local plan = nil
local K = 1.0

local function Split(line, sep)
  local out = {}
  for piece in (line .. sep):gmatch("(.-)" .. sep) do out[#out + 1] = piece end
  return out
end

local function Num(text)
  local v = tonumber(text)
  if v == nil then error("The plan has something other than a number where a number belongs: " .. tostring(text)) end
  return v
end

local function Size(mm)
  if plan and plan.units == "in" then return string.format("%.3f in", mm / 25.4) end
  return string.format("%.2f mm", mm)
end

-- ---- reading the plan ----
-- One thing to a line, its parts divided by tabs. Lengths are in millimeters from the bottom left corner of the blank.
local function ReadPlan(path)
  local file = io.open(path, "r")
  if file == nil then return nil, "The file could not be opened." end
  local p = { bits = {}, sides = {}, notes = {} }
  local side, op, relief = nil, nil, nil
  local first = true
  for raw in file:lines() do
    local line = raw:gsub("\r$", "")
    local f = Split(line, "\t")
    local key = f[1]
    if first then
      first = false
      if key ~= "BLACK CHAPEL CUTTING PLAN" then file:close() return nil, "That is not a cutting plan from the Guitar Designer." end
      if f[2] ~= VERSION then file:close() return nil, "This plan was made for another version of this add-on. Save the plan again and install the add-on that comes with it." end
    elseif key == "name" then p.name = f[2]
    elseif key == "blank" then p.w, p.l, p.t = Num(f[2]), Num(f[3]), Num(f[4])
    elseif key == "units" then p.units = f[2]
    elseif key == "zero" then p.zero = f[2]
    elseif key == "safe" then p.safe = Num(f[2])
    elseif key == "leave" then p.leave = Num(f[2])
    elseif key == "bit" then p.bits[#p.bits + 1] = { key = f[2], dia = Num(f[3]), depth = Num(f[4]), type = f[5], what = f[6] }
    elseif key == "note" then p.notes[#p.notes + 1] = f[2]
    elseif key == "side" then side = { name = f[2], title = f[3], layers = {}, paths = {}, ops = {} } p.sides[#p.sides + 1] = side
    elseif key == "layer" then side.layers[#side.layers + 1] = { name = f[2], r = Num(f[3]), g = Num(f[4]), b = Num(f[5]) }
    elseif key == "path" then side.paths[#side.paths + 1] = { layer = f[2], closed = f[3] == "1", spans = f[4] }
    elseif key == "circle" then side.paths[#side.paths + 1] = { layer = f[2], closed = true, x = Num(f[3]), y = Num(f[4]), r = Num(f[5]) }
    elseif key == "op" then
      op = { name = f[2], kind = f[3], bits = Split(f[4], "+"), depth = Num(f[5]), layer = f[6], tabs = {} }
      side.ops[#side.ops + 1] = op
    elseif key == "tabs" then op.tab_length, op.tab_thickness = Num(f[2]), Num(f[3])
    elseif key == "tab" then op.tabs[#op.tabs + 1] = { x = Num(f[2]), y = Num(f[3]) }
    elseif key == "relief" then relief = { nx = Num(f[2]), ny = Num(f[3]), rows = {} } side.relief = relief
    elseif key == "row" then relief.rows[#relief.rows + 1] = f[2]
    elseif key == "end" then p.whole = true
    end
  end
  file:close()
  if not p.whole then return nil, "The file stops partway through. Save it again from the Guitar Designer." end
  return p, nil
end

-- ---- drawing ----
local function AddContour(job, layer_name, contour)
  local object = CreateCadContour(contour)
  job.LayerManager:GetLayerWithName(layer_name):AddObject(object, true)
  return object
end

-- a path is points divided by spaces: "L x y" is a straight line there, "A x y cx cy 1" an arc about (cx, cy), 1 for counterclockwise
local function PathContour(path)
  local contour = Contour(0.0)
  if path.r then
    local left, right, middle = Point2D((path.x - path.r) * K, path.y * K), Point2D((path.x + path.r) * K, path.y * K), Point2D(path.x * K, path.y * K)
    contour:AppendPoint(right)
    contour:ArcTo(left, middle, true)
    contour:ArcTo(right, middle, true)
    return contour
  end
  local w = Split(path.spans, " ")
  contour:AppendPoint(Point2D(Num(w[1]) * K, Num(w[2]) * K))
  local i = 3
  while i <= #w do
    local x, y = Num(w[i + 1]) * K, Num(w[i + 2]) * K
    if w[i] == "A" then
      contour:ArcTo(Point2D(x, y), Point2D(Num(w[i + 3]) * K, Num(w[i + 4]) * K), w[i + 5] == "1")
      i = i + 6
    else
      contour:LineTo(Point2D(x, y))
      i = i + 3
    end
  end
  return contour
end

local function DrawSide(job, side)
  side.objects = {}
  for _, layer in ipairs(side.layers) do
    job.LayerManager:GetLayerWithName(layer.name):SetColor(layer.r, layer.g, layer.b)
    side.objects[layer.name] = {}
  end
  for _, path in ipairs(side.paths) do
    local list = side.objects[path.layer]
    list[#list + 1] = AddContour(job, path.layer, PathContour(path))
  end
end

-- The contours: a grid of heights over the whole blank, in hundredths of a millimeter above the face that is down.
-- A row is numbers divided by spaces; "4445*300" is the same height 300 times over.
local function AddRelief(job, side)
  local r = side.relief
  local relief = Relief(r.nx, r.ny, plan.w * K, plan.l * K)
  if relief.Error then error("Aspire could not make a 3D model of this size.") end
  local bar = ProgressBar("Reading the contours of the " .. side.title:lower(), ProgressBar.LINEAR)
  for j = 1, r.ny do
    local x = 0
    for piece in r.rows[j]:gmatch("%S+") do
      local height, times = piece:match("^(%d+)%*(%d+)$")
      if height == nil then height, times = piece, 1 end
      local z = Num(height) / 100 * K
      for _ = 1, Num(times) do relief:Set(x, j - 1, z) x = x + 1 end
    end
    if x ~= r.nx then bar:Finished() error("A row of the contours is the wrong length.") end
    if j % 20 == 0 then bar:SetPercentProgress(math.floor(100 * j / r.ny)) end
  end
  bar:Finished()
  local components = job.ComponentManager
  components:AddRelief(relief, CombineMode.Add, "Contours of the " .. side.title:lower())
  components:UpdatePreviews()
  components:UpdateCompositeModel()
  job:UpdateModelPosition()
end

-- ---- toolpaths ----
local function Position()
  local block = MaterialBlock()
  local box = block.MaterialBox
  local pos = ToolpathPosData()
  pos:SetHomePosition(box.BLC.x, box.BLC.y, box.TRC.z + 2 * plan.safe * K)
  pos.SafeZGap = plan.safe * K
  return pos
end

local function Select(job, objects)
  local selection = job.Selection
  selection:Clear()
  for _, object in ipairs(objects) do selection:Add(object, true, true) end
  selection:GroupSelectionFinished()
end

local function PocketData(depth, raster)
  local data = PocketParameterData()
  data.StartDepth = 0.0
  data.CutDepth = depth * K
  data.CutDirection = ProfileParameterData.CLIMB_DIRECTION
  data.Allowance = 0.0
  data.DoRasterClearance = raster
  data.RasterAngle = 0
  data.ProfilePassType = PocketParameterData.PROFILE_LAST
  data.DoRamping = false
  data.ProjectToolpath = false
  return data
end

-- Each of these returns the id of the toolpath, or nil when Aspire would not make it.
local make = {}

function make.pocket(name, op, tools)
  return ToolpathManager():CreatePocketingToolpath(name, tools[1], tools[2], PocketData(op.depth, false), Position(), GeometrySelector(), true, false)
end

function make.drill(name, op, tools)
  local data = DrillParameterData()
  data.StartDepth = 0.0
  data.CutDepth = op.depth * K
  data.DoPeckDrill = true
  data.PeckRetractGap = plan.safe * K
  data.ProjectToolpath = false
  return ToolpathManager():CreateDrillingToolpath(name, tools[1], data, Position(), GeometrySelector(), true, false)
end

function make.rough3d(name, op, tools)
  local data = RoughingParameterData()
  data.StartDepth = 0.0
  data.CutDepth = plan.t * K
  data.MachiningAllowance = plan.leave * K
  data.Allowance = 0.0
  data.DoZLevelRoughing = true
  data.ZLevelStrategy = RoughingParameterData.OFFSET
  data.ZLevelProfile = RoughingParameterData.LAST
  data.RasterAngle = 0
  return ToolpathManager():CreateRoughingToolpath(name, tools[1], data, Position(), GeometrySelector(), false)
end

function make.finish3d(name, op, tools)
  return ToolpathManager():CreateFinishingToolpath(name, tools[1], PocketData(plan.t, true), Position(), GeometrySelector(), true, false)
end

function make.outline(name, op, tools, objects, say)
  local depth, tabs = op.depth, #op.tabs > 0
  if tabs then
    for _, tab in ipairs(op.tabs) do
      local done = pcall(function()
        local contour = CastCadObjectToCadContour(objects[1])
        local at = Point2D(tab.x * K, tab.y * K)
        -- (Vectric's documentation gives this method two spellings)
        if not pcall(function() contour:InsertToolpathTabAtPoint(at) end) then contour:InsertToolpathAtTabAtPoint(at) end
      end)
      if not done then tabs = false end
    end
    if not tabs then
      -- without tabs the body would come loose, so the cut stops short instead
      depth = plan.t - op.tab_thickness
      say(name .. ": the tabs could not be placed, so this cut stops " .. Size(op.tab_thickness) .. " short of going through. Add tabs to the outline in Aspire, then set the full depth.")
    end
  end
  local data = ProfileParameterData()
  data.StartDepth = 0.0
  data.CutDepth = depth * K
  data.CutDirection = ProfileParameterData.CLIMB_DIRECTION
  data.ProfileSide = ProfileParameterData.PROFILE_OUTSIDE
  data.Allowance = 0.0
  data.KeepStartPoints = false
  data.CreateSquareCorners = false
  data.CornerSharpen = false
  data.UseTabs = tabs
  data.TabLength = (op.tab_length or 0) * K
  data.TabThickness = (op.tab_thickness or 0) * K
  data.Use3dTabs = false
  data.ProjectToolpath = false
  local ramp = RampingData()
  ramp.DoRamping = false
  local lead = LeadInOutData()
  lead.DoLeadIn = false
  lead.DoLeadOut = false
  return ToolpathManager():CreateProfilingToolpath(name, tools[1], data, ramp, lead, Position(), GeometrySelector(), true, false)
end

-- ---- the window ----
local function Escape(text)
  return (tostring(text):gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"))
end

-- (the tags are put together here because the page this file is kept in may not hold whole ones)
local function Tag(name) return "<" .. name .. ">" end
local HEAD = Tag("!DOCTYPE html") .. Tag("html") .. Tag("head") .. [[<meta http-equiv="Content-Type" content="text/html; charset=utf-8"><style>
body{font:13px Segoe UI,Arial,sans-serif;color:#1c1c1c;background:#fff;margin:16px}h1{font-size:17px;margin:0 0 4px}p{margin:6px 0}
table{border-collapse:collapse;width:100%;margin:10px 0}td{padding:6px 4px;border-top:1px solid #ddd;vertical-align:top}small{color:#555}
input,button{font:13px Segoe UI,Arial,sans-serif;padding:3px 10px}ul{margin:6px 0;padding-left:18px}</style></head>]] .. Tag("body")

local function PickBits()
  local rows = {}
  for i, bit in ipairs(plan.bits) do
    rows[#rows + 1] = '<tr><td><b>' .. Escape(Size(bit.dia)) .. '</b><br><small>' .. Escape(bit.what) .. '. Reaches ' .. Escape(Size(bit.depth)) .. ' deep.</small></td><td><span id="BitName' .. i .. '">None picked</span></td><td><input id="Bit' .. i .. '" class="ToolPicker" name="Bit' .. i .. '" type="button" value="Pick..."></td></tr>'
  end
  local html = HEAD .. '<h1>' .. Escape(plan.name) .. '</h1><p>Blank: ' .. Escape(Size(plan.w)) .. ' wide, ' .. Escape(Size(plan.l)) .. ' long, ' .. Escape(Size(plan.t)) .. ' thick.</p><p>Pick each bit from your tool list. A cut with no bit picked is left out, and its shapes are still drawn.</p><table>' .. table.concat(rows) .. '</table><p><button id="ButtonOK" type="button">Make the job</button> <button id="ButtonCancel" type="button">Cancel</button></p></body></html>'
  local dialog = HTML_Dialog(true, html, 620, 260 + 62 * #plan.bits, TITLE)
  for i, bit in ipairs(plan.bits) do
    local id = ToolDBId()
    pcall(function() id:LoadDefaults(REGISTRY, bit.key) end)
    dialog:AddLabelField("BitName" .. i, "None picked")
    dialog:AddToolPicker("Bit" .. i, "BitName" .. i, id)
    if bit.type == "ball" then
      dialog:AddToolPickerValidToolType("Bit" .. i, Tool.BALL_NOSE)
    else
      dialog:AddToolPickerValidToolType("Bit" .. i, Tool.END_MILL)
      if bit.type == "drill" then dialog:AddToolPickerValidToolType("Bit" .. i, Tool.THROUGH_DRILL) end
    end
  end
  if not dialog:ShowDialog() then return nil end
  local tools, wrong = {}, {}
  for i, bit in ipairs(plan.bits) do
    local tool = dialog:GetTool("Bit" .. i)
    if tool ~= nil then
      local dia = tool.ToolDia
      if not tool.InMM then dia = dia * 25.4 end
      -- a 3/16 in drill picked for a 4.8 mm hole is close enough; a different bit is not
      if math.abs(dia - bit.dia) > (bit.type == "drill" and 0.3 or 0.2) then
        wrong[#wrong + 1] = Size(bit.dia) .. " is needed and " .. Size(dia) .. " was picked"
      else
        tools[bit.key] = tool
        pcall(function() tool.ToolDBId:SaveDefaults(REGISTRY, bit.key) end)
      end
    end
  end
  if #wrong > 0 then
    MessageBox("These bits are not the size the plan was made for:\n\n" .. table.concat(wrong, "\n") .. "\n\nPick bits of the right size, or change the bit in the Guitar Designer and save the plan again.")
    return PickBits()
  end
  return tools
end

local function Report(made, said)
  local list = function(items)
    local out = {}
    for _, text in ipairs(items) do out[#out + 1] = '<li>' .. Escape(text) .. '</li>' end
    return '<ul>' .. table.concat(out) .. '</ul>'
  end
  local html = HEAD .. '<h1>' .. Escape(plan.name) .. '</h1><p>' .. made .. ' toolpaths made, numbered in the order to cut them.</p>'
  if #said > 0 then html = html .. '<p><b>Left for you</b></p>' .. list(said) end
  if #plan.notes > 0 then html = html .. '<p><b>Good to know</b></p>' .. list(plan.notes) end
  html = html .. '<p><b>Before you cut</b></p>' .. list({ "Preview every toolpath on both sides and look at the result.", "Check each depth against your bit's cutting length, and look for the collet or a clamp in the way.", "Cut a test in scrap first." }) .. '<p><button id="ButtonOK" type="button">Close</button></p></body></html>'
  HTML_Dialog(true, html, 640, 620, TITLE):ShowDialog()
end

-- ---- making the job ----
local function MakeJob()
  local bounds = Box2D(Point2D(0, 0), Point2D(plan.w * K, plan.l * K))
  local on_surface = plan.zero ~= "bed"
  if #plan.sides > 1 then
    return CreateNew2SidedJob(plan.name, bounds, plan.t * K, plan.units ~= "in", on_surface, VectricJob.AROUND_Y)
  end
  return CreateNewJob(plan.name, bounds, plan.t * K, plan.units ~= "in", on_surface)
end

function main(script_path)
  local registry = Registry(REGISTRY)
  local picker = FileDialog()
  if not picker:FileOpen("bcplan", registry:GetString("Folder", "") .. "*.bcplan", "Cutting plans (*.bcplan)|*.bcplan||") then return false end
  local why
  plan, why = ReadPlan(picker.PathName)
  if plan == nil then MessageBox(why) return false end
  pcall(function() registry:SetString("Folder", picker.PathName:match("^(.*[\\/])") or "") end)
  K = plan.units == "in" and 1 / 25.4 or 1.0

  local tools = PickBits()
  if tools == nil then return false end
  if not MakeJob() then MessageBox("Aspire could not make the job.") return false end

  local job = VectricJob()
  local said, made = {}, 0
  local say = function(text) said[#said + 1] = text end
  -- the new job opens on its top side
  for index, side in ipairs(plan.sides) do
    if index > 1 then job:SwitchActiveSide() end
    DrawSide(job, side)
    if side.relief then
      if job.IsAspire then
        local done, problem = pcall(AddRelief, job, side)
        if not done then side.relief = nil say("The contours of the " .. side.title:lower() .. " could not be added: " .. tostring(problem)) end
      else
        side.relief = nil
        say("The contours need Aspire. This program cannot rough or finish a 3D model, so they are left out.")
      end
    end
    for _, op in ipairs(side.ops) do
      local name = op.name
      local picked, missing = {}, nil
      for i, key in ipairs(op.bits) do
        if tools[key] == nil then missing = key else picked[i] = tools[key] end
      end
      if (op.kind == "rough3d" or op.kind == "finish3d") and not side.relief then
        -- nothing to cut: the reason has been given already
      elseif missing then
        for _, bit in ipairs(plan.bits) do if bit.key == missing then say(name .. ": not made, because no " .. Size(bit.dia) .. " bit was picked.") end end
      else
        local objects = side.objects[op.layer]
        Select(job, objects)
        local done, id = pcall(make[op.kind], name, op, picked, objects, say)
        if done and id ~= nil then made = made + 1 else say(name .. ": Aspire did not make this toolpath." .. (done and "" or " " .. tostring(id))) end
      end
    end
    job.Selection:Clear()
  end
  if #plan.sides > 1 then job:SwitchActiveSide() end
  job:Refresh2DView()
  Report(made, said)
  return true
end
