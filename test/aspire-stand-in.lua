-- A stand-in for Vectric Aspire, for testing the add-on (src/export/gadget). It has the objects, methods and properties the
-- add-on uses, written from Vectric's Lua documentation (version 12 and 13), and nothing else: a name that is not in the
-- documentation, a wrong number of arguments or a wrong kind of value is an error. It records what it is told to make.
-- It is not Aspire: it shows that the add-on speaks the language the documentation describes, not that Aspire agrees.
LOG = { jobs = {}, sides = {}, messages = {}, dialogs = {}, selections = 0 }
ANSWERS = ANSWERS or {}

local function kind(v) if type(v) == "table" and rawget(v, "__is") then return rawget(v, "__is") end return type(v) end
local function check(where, want, ...)
  local n = select("#", ...)
  if n ~= #want then error(where .. ": " .. #want .. " arguments expected, " .. n .. " given", 3) end
  for i = 1, n do
    local v = select(i, ...)
    local ok = false
    for one in want[i]:gmatch("[^|]+") do if kind(v) == one then ok = true end end
    if not ok then error(where .. ": argument " .. i .. " is a " .. kind(v) .. ", not a " .. want[i], 3) end
  end
end
-- an object with documented properties (name = kind, "r:" in front when it is read only) and methods
local function object(is, props, methods, values)
  local self, data = { __is = is }, values or {}
  return setmetatable(self, {
    __index = function(_, k)
      if methods[k] then return methods[k] end
      if props[k] then return data[k] end
      error(is .. " has no " .. tostring(k), 2)
    end,
    __newindex = function(_, k, v)
      if not props[k] then error(is .. " has no property " .. tostring(k), 2) end
      if props[k]:sub(1, 2) == "r:" then error(is .. "." .. k .. " can only be read", 2) end
      if kind(v) ~= props[k] then error(is .. "." .. k .. " is a " .. props[k] .. ", not a " .. kind(v), 2) end
      data[k] = v
    end, __data = data })
end
function DATA(o) return getmetatable(o).__data end

function Point2D(...) check("Point2D", { "number", "number" }, ...) local x, y = ... return object("Point2D", { x = "number", y = "number", X = "number", Y = "number" }, {}, { x = x, y = y, X = x, Y = y }) end
local function Point3D(x, y, z) return object("Point3D", { x = "number", y = "number", z = "number" }, {}, { x = x, y = y, z = z }) end
function Box2D(...) check("Box2D", { "Point2D", "Point2D" }, ...) local a, b = ... return object("Box2D", {}, {}, { a = a, b = b }) end

function Contour(...)
  check("Contour", { "number" }, ...)
  local spans, at = {}, nil
  local c
  c = object("Contour", { IsOpen = "r:boolean" }, {
    AppendPoint = function(_, ...) check("AppendPoint", { "Point2D" }, ...) local p = ... at = p spans[#spans + 1] = { "M", p.x, p.y } return true end,
    LineTo = function(_, ...) check("LineTo", { "Point2D" }, ...) if not at then error("LineTo on an empty contour") end local p = ... at = p spans[#spans + 1] = { "L", p.x, p.y } return true end,
    ArcTo = function(_, ...) check("ArcTo", { "Point2D", "Point2D", "boolean" }, ...) local p, m, ccw = ...
      local r1, r2 = math.sqrt((at.x - m.x) ^ 2 + (at.y - m.y) ^ 2), math.sqrt((p.x - m.x) ^ 2 + (p.y - m.y) ^ 2)
      if math.abs(r1 - r2) > 0.002 * math.max(1, r1 / 50) then error("an arc's two ends are not the same distance from its center: " .. r1 .. " and " .. r2) end
      at = p spans[#spans + 1] = { "A", p.x, p.y, m.x, m.y, ccw } return true end,
  }, { spans = spans })
  return c
end
function CreateCadContour(...)
  check("CreateCadContour", { "Contour" }, ...)
  local c = ...
  local tabs = {}
  local tab = function(_, ...) check("tab", { "Point2D" }, ...) if ANSWERS.no_tabs then error("tabs refused") end local p = ... tabs[#tabs + 1] = { p.x, p.y } return true end
  return object("CadContour", { ClassName = "r:string" }, { GetContour = function() return c end, [ANSWERS.other_spelling and "InsertToolpathAtTabAtPoint" or "InsertToolpathTabAtPoint"] = tab }, { spans = DATA(c).spans, tabs = tabs })
end
function CastCadObjectToCadContour(...) check("CastCadObjectToCadContour", { "CadContour" }, ...) return (...) end

CombineMode = { Add = 1, Subtract = 2, MergeHeighest = 3, MergeLowest = 4, Multiply = 5, Replace = 6 }
function Relief(...)
  check("Relief", { "number", "number", "number", "number" }, ...)
  local nx, ny, w, h = ...
  local z = {}
  return object("Relief", { Error = "r:boolean" }, { Set = function(_, ...) check("Set", { "number", "number", "number" }, ...) local x, y, v = ... if x < 0 or y < 0 or x >= nx or y >= ny then error("outside the relief") end z[y * nx + x] = v end }, { Error = false, nx = nx, ny = ny, w = w, h = h, z = z })
end
ProgressBar = setmetatable({ LINEAR = 1, PINGPONG = 2 }, { __call = function(_, ...) check("ProgressBar", { "string", "number" }, ...) return object("ProgressBar", {}, { SetPercentProgress = function(_, ...) check("SetPercentProgress", { "number" }, ...) end, Finished = function() end }) end })

local job, block = nil, nil
local function side_of() return LOG.sides[LOG.active] end
local function new_job(two, name, box, thick, in_mm, on_surface)
  local a, b = DATA(box).a, DATA(box).b
  LOG.jobs[#LOG.jobs + 1] = { two = two, name = name, x0 = a.x, y0 = a.y, x1 = b.x, y1 = b.y, thick = thick, in_mm = in_mm, on_surface = on_surface }
  LOG.active = 1 LOG.sides = {}
  for i = 1, two and 2 or 1 do LOG.sides[i] = { layers = {}, order = {}, toolpaths = {}, reliefs = {}, selected = {}, selected_done = true } end
  local top = on_surface and 0 or thick
  block = { thick = thick, box = object("Box3D", { BLC = "r:Point3D", TRC = "r:Point3D", ZLength = "r:number" }, {}, { BLC = Point3D(a.x, a.y, top - thick), TRC = Point3D(b.x, b.y, top), ZLength = thick }) }
  local selection = object("SelectionList", {}, {
    Clear = function() side_of().selected = {} LOG.selections = LOG.selections + 1 end,
    Add = function(_, ...) check("Selection:Add", { "CadContour", "boolean", "boolean" }, ...) local s = side_of() s.selected[#s.selected + 1] = (...) s.selected_done = false end,
    GroupSelectionFinished = function() side_of().selected_done = true end })
  local layers = object("CadLayerManager", {}, { GetLayerWithName = function(_, ...)
    check("GetLayerWithName", { "string" }, ...)
    local name, s = (...), side_of()
    if not s.layers[name] then s.order[#s.order + 1] = name s.layers[name] = { objects = {} } end
    local L = s.layers[name]
    return object("CadLayer", { Name = "string", Visible = "boolean" }, {
      AddObject = function(_, ...) check("AddObject", { "CadContour", "boolean" }, ...) L.objects[#L.objects + 1] = (...) end,
      SetColor = function(_, ...) check("SetColor", { "number", "number", "number" }, ...) L.color = { ... } end })
  end })
  local components = object("ComponentManager", {}, {
    AddRelief = function(_, ...) check("AddRelief", { "Relief", "number", "string" }, ...) if not ANSWERS.aspire then error("Aspire only") end local s = side_of() s.reliefs[#s.reliefs + 1] = DATA((...)) return "id" end,
    UpdatePreviews = function() end, UpdateCompositeModel = function() end })
  job = object("VectricJob", { Exists = "r:boolean", IsAspire = "r:boolean", LayerManager = "r:CadLayerManager", Selection = "r:SelectionList", ComponentManager = "r:ComponentManager" }, {
    SwitchActiveSide = function() if not two then error("not a two sided job") end LOG.active = 3 - LOG.active end,
    UpdateModelPosition = function() side_of().positioned = true end, Refresh2DView = function() LOG.refreshed = true end },
    { Exists = true, IsAspire = ANSWERS.aspire, LayerManager = layers, Selection = selection, ComponentManager = components })
  return not ANSWERS.no_job
end
function CreateNewJob(...) check("CreateNewJob", { "string", "Box2D", "number", "boolean", "boolean" }, ...) return new_job(false, ...) end
function CreateNew2SidedJob(...) check("CreateNew2SidedJob", { "string", "Box2D", "number", "boolean", "boolean", "number" }, ...) LOG.flip = select(6, ...) return new_job(true, ...) end
VectricJob = setmetatable({ AROUND_X = 1, AROUND_Y = 2 }, { __call = function() return job end })
function MaterialBlock() return object("MaterialBlock", { MaterialBox = "r:Box3D", Thickness = "r:number", InMM = "r:boolean" }, {}, { MaterialBox = block.box, Thickness = block.thick, InMM = true }) end

function ToolpathPosData() return object("ToolpathPosData", { SafeZGap = "number", StartZGap = "number" }, { SetHomePosition = function(_, ...) check("SetHomePosition", { "number", "number", "number" }, ...) end }) end
function GeometrySelector() return object("GeometrySelector", {}, {}) end
ProfileParameterData = setmetatable({ CLIMB_DIRECTION = 1, CONVENTIONAL_DIRECTION = 2, PROFILE_OUTSIDE = 1, PROFILE_INSIDE = 2, PROFILE_ON = 3 }, { __call = function() return object("ProfileParameterData", { StartDepth = "number", CutDepth = "number", CutDirection = "number", ProfileSide = "number", Allowance = "number", KeepStartPoints = "boolean", CreateSquareCorners = "boolean", CornerSharpen = "boolean", UseTabs = "boolean", TabLength = "number", TabThickness = "number", Use3dTabs = "boolean", ProjectToolpath = "boolean" }, {}) end })
PocketParameterData = setmetatable({ PROFILE_NONE = 0, PROFILE_FIRST = 1, PROFILE_LAST = 2 }, { __call = function() return object("PocketParameterData", { StartDepth = "number", CutDepth = "number", CutDirection = "number", Allowance = "number", DoRasterClearance = "boolean", RasterAngle = "number", ProfilePassType = "number", DoRamping = "boolean", RampDistance = "number", ProjectToolpath = "boolean" }, {}) end })
RoughingParameterData = setmetatable({ RASTER_X = 0, RASTER_Y = 1, OFFSET = 2, LAST = 0, FIRST = 1, NONE = 2 }, { __call = function() return object("RoughingParameterData", { StartDepth = "number", CutDepth = "number", MachiningAllowance = "number", Allowance = "number", DoZLevelRoughing = "boolean", ZLevelStrategy = "number", ZLevelProfile = "number", RasterAngle = "number" }, {}) end })
function DrillParameterData() return object("DrillParameterData", { StartDepth = "number", CutDepth = "number", DoPeckDrill = "boolean", PeckRetractGap = "number", ProjectToolpath = "boolean" }, {}) end
function RampingData() return object("RampingData", { DoRamping = "boolean" }, {}) end
function LeadInOutData() return object("LeadInOutData", { DoLeadIn = "boolean", DoLeadOut = "boolean" }, {}) end

local function record(what, name, tool, clear, data)
  local s = side_of()
  if not s.selected_done then error("GroupSelectionFinished was not called") end
  if #s.selected == 0 then return nil end
  if ANSWERS.refuse and name:find(ANSWERS.refuse, 1, true) then return nil end
  s.toolpaths[#s.toolpaths + 1] = { what = what, name = name, tool = DATA(tool), clear = clear and DATA(clear) or nil, data = DATA(data), selected = s.selected }
  return "id"
end
function ToolpathManager()
  return object("ToolpathManager", {}, {
    CreatePocketingToolpath = function(_, ...) check("CreatePocketingToolpath", { "string", "Tool", "Tool|nil", "PocketParameterData", "ToolpathPosData", "GeometrySelector", "boolean", "boolean" }, ...) local n, t, c, d = ... return record("pocket", n, t, c, d) end,
    CreateDrillingToolpath = function(_, ...) check("CreateDrillingToolpath", { "string", "Tool", "DrillParameterData", "ToolpathPosData", "GeometrySelector", "boolean", "boolean" }, ...) local n, t, d = ... return record("drill", n, t, nil, d) end,
    CreateProfilingToolpath = function(_, ...) check("CreateProfilingToolpath", { "string", "Tool", "ProfileParameterData", "RampingData", "LeadInOutData", "ToolpathPosData", "GeometrySelector", "boolean", "boolean" }, ...) local n, t, d = ... return record("profile", n, t, nil, d) end,
    CreateRoughingToolpath = function(_, ...) check("CreateRoughingToolpath", { "string", "Tool", "RoughingParameterData", "ToolpathPosData", "GeometrySelector", "boolean" }, ...) if not ANSWERS.aspire then error("Aspire only") end local n, t, d = ... return record("rough", n, t, nil, d) end,
    CreateFinishingToolpath = function(_, ...) check("CreateFinishingToolpath", { "string", "Tool", "PocketParameterData", "ToolpathPosData", "GeometrySelector", "boolean", "boolean" }, ...) if not ANSWERS.aspire then error("Aspire only") end local n, t, d = ... return record("finish", n, t, nil, d) end,
  })
end

Tool = { BALL_NOSE = 1, END_MILL = 2, THROUGH_DRILL = 3 }
function ToolDBId() return object("ToolDBId", {}, { LoadDefaults = function(_, ...) check("LoadDefaults", { "string", "string" }, ...) end, SaveDefaults = function(_, ...) check("SaveDefaults", { "string", "string" }, ...) end }) end
function HTML_Dialog(...)
  check("HTML_Dialog", { "boolean", "string", "number", "number", "string" }, ...)
  local _, html = ...
  local d = { html = html, pickers = {}, types = {} }
  LOG.dialogs[#LOG.dialogs + 1] = d
  return object("HTML_Dialog", {}, {
    AddLabelField = function(_, ...) check("AddLabelField", { "string", "string" }, ...) if not html:find('id="' .. (...) .. '"', 1, true) then error("no such element: " .. (...)) end end,
    AddToolPicker = function(_, ...) check("AddToolPicker", { "string", "string", "ToolDBId" }, ...) if not html:find('id="' .. (...) .. '" class="ToolPicker"', 1, true) then error("no such picker") end d.pickers[(...)] = true end,
    AddToolPickerValidToolType = function(_, ...) check("AddToolPickerValidToolType", { "string", "number" }, ...) local id, t = ... d.types[id] = (d.types[id] or "") .. t end,
    ShowDialog = function() return not (ANSWERS.cancel and #LOG.dialogs == 1) end,
    GetTool = function(_, ...)
      check("GetTool", { "string" }, ...)
      local dia = ANSWERS.tools[tonumber((...):match("%d+"))]
      if not dia then return nil end
      if #LOG.dialogs == 1 and ANSWERS.wrong_first then dia = dia + 3 end
      local inch = ANSWERS.inch_tools
      return object("Tool", { ToolDia = "number", InMM = "boolean", Name = "r:string", ToolDBId = "r:ToolDBId" }, {}, { ToolDia = inch and dia / 25.4 or dia, InMM = not inch, Name = "Bit " .. dia, ToolDBId = ToolDBId() })
    end })
end
function MessageBox(...) check("MessageBox", { "string" }, ...) LOG.messages[#LOG.messages + 1] = (...) end
function FileDialog() return object("FileDialog", { PathName = "r:string" }, { FileOpen = function(_, ...) check("FileOpen", { "string", "string", "string" }, ...) return not ANSWERS.no_file end }, { PathName = "C:\\plans\\guitar.bcplan" }) end
function Registry(...) check("Registry", { "string" }, ...) return object("Registry", {}, { GetString = function(_, ...) check("GetString", { "string", "string" }, ...) return select(2, ...) end, SetString = function(_, ...) check("SetString", { "string", "string" }, ...) LOG.folder = select(2, ...) end }) end
io = { open = function(path) if path ~= "C:\\plans\\guitar.bcplan" then return nil end local at = 1 return { lines = function() return function() if at > #PLAN_TEXT then return nil end local e = PLAN_TEXT:find("\n", at, true) or #PLAN_TEXT + 1 local line = PLAN_TEXT:sub(at, e - 1) at = e + 1 return line end end, close = function() end } end }
-- Vectric's "strict" module: a name that was never defined is an error
package.preload["strict"] = function() setmetatable(_G, { __index = function(_, k) error("the name " .. tostring(k) .. " is not defined", 2) end }) return true end
