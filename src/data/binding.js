// What binding is shown as on the drawing and in the 3D picture. Looks only: no file carries it.
import { BINDING_COLORS } from '../fretboard/engine.js';
export const BINDING_MATERIALS = [['cream', 'Cream plastic'], ['white', 'White plastic'], ['ivoroid', 'Ivoroid'], ['black', 'Black plastic'], ['tortoise', 'Tortoise'], ['maple', 'Maple'], ['walnut', 'Walnut'], ['rosewood', 'Rosewood']];
export const bindingColor = (key) => BINDING_COLORS[key] || BINDING_COLORS.cream;
