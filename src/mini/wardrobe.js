// What the figure wears: one look per weekday, 0 is Sunday.
//
// A look says which pieces it is made of and gives every piece its colours, as a
// ramp of five: outline, shadow, base, light, shine.
//   hat    { kind: 'beanie' | 'beret' | 'muffs' | 'band' | 'none', bobble }
//   top    { cut: 'coat' | 'long' | 'puffer' | 'sweater' | 'jacket',
//            closing: 'double' | 'single' | 'zip' | 'belt' | 'none',
//            texture: 'quilt' | 'cable' | 'fairisle', trim: 'fur' }
//   scarf  'long' | 'snood' | 'none'
//   skirt  { length, flare, pattern: 'pleats' | 'plaid' }
//   boots  { shaft: height of the leg in px, cuff }
//   hands  'mittens' | 'bare'
import { Palette } from './raster';

const RED = ['#4a0f14', '#8c1f28', '#b92f36', '#d94c4c', '#f07a70'];
const CANDY = ['#4a0f14', '#8c1f28', '#b92f36', '#d94c4c', '#fbeedd'];
const CREAM = ['#5a4a3c', '#b8a48c', '#e0d2bc', '#fbf3e2', '#ffffff'];
const WHITE = ['#5a6272', '#aab4c6', '#d5dce8', '#f4f7fb', '#ffffff'];
const CAMEL = ['#3a1c12', '#8a5230', '#b87a46', '#d8a064', '#efc48c'];
const BROWN = ['#1c0f0c', '#4a2a1c', '#6e4028', '#935a38', '#b87c50'];
const BLACK = ['#08080c', '#17171f', '#26262f', '#3a3a46', '#585866'];
const DENIM = ['#12131f', '#23263a', '#343a56', '#4a5276', '#6a7498'];
const SOLE = ['#100a0a', '#1c1414', '#2c2020', '#443434', '#5c4a48'];
const PINK = ['#5e2238', '#b05878', '#d98099', '#f2a8b8', '#ffd6de'];
const SKY = ['#1c2c48', '#4a74a4', '#74a2cc', '#a4cbe8', '#d8eefc'];
const GREEN = ['#0c1c16', '#1c3e30', '#2c5a45', '#437a5e', '#6ba283'];
const WINE = ['#2a0a14', '#561a2a', '#7c2a3e', '#a04256', '#c86e7e'];
const GREY = ['#26262e', '#5a5c68', '#80828f', '#a8aab6', '#d0d2dc'];
const MUSTARD = ['#4a2c08', '#a06a18', '#d0942c', '#eeb94e', '#ffdf90'];
const GOLD = ['#3a2408', '#8a6420', '#b88a34', '#e4bc5c', '#ffe9a8'];

// the person wearing them
const SELF = {
  skin: ['#4a2018', '#b06a48', '#d08c62', '#e8ac80', '#f8cda4'],
  hair: ['#160d10', '#2a1719', '#45282a', '#66403a', '#94624c'],
  eye: ['#1a0d10', '#4a2a1e', '#7a4a30', '#c8b8a8', '#fff6ea'],
  lip: ['#5a1c1c', '#a03c3e', '#c04a48', '#d87868', '#ee9c84'],
  air: ['#8fa3bd', '#b9c8da', '#d6e1ec', '#eef4fa', '#ffffff'],
};

const LOOKS = [
  { // Sunday: a cable sweater, plaid skirt and earmuffs
    hat: { kind: 'muffs' }, top: { cut: 'sweater', texture: 'cable' }, scarf: 'none', hands: 'bare',
    skirt: { length: 7, flare: 2.4, pattern: 'plaid' }, boots: { shaft: 3.4, cuff: true },
    colours: { hat: PINK, fold: WHITE, coat: CREAM, skirt: WINE, legs: BLACK, boot: CAMEL, cuff: CREAM, sole: SOLE, trim: BROWN },
  },
  { // Monday: a long green coat, cream snood and wine beret
    hat: { kind: 'beret' }, top: { cut: 'long', closing: 'belt' }, scarf: 'snood', hands: 'mittens',
    boots: { shaft: 5.5, cuff: false },
    colours: { hat: WINE, coat: GREEN, scarf: CREAM, mitt: CREAM, legs: BLACK, boot: BROWN, cuff: BROWN, sole: SOLE, trim: BROWN },
  },
  { // Tuesday: an ice-blue puffer with a fur collar
    hat: { kind: 'beanie' }, top: { cut: 'puffer', closing: 'zip', texture: 'quilt', trim: 'fur' }, scarf: 'none', hands: 'mittens',
    boots: { shaft: 4, cuff: true },
    colours: { hat: WHITE, fold: WHITE, bob: SKY, coat: SKY, fluff: WHITE, mitt: WHITE, legs: BLACK, boot: WHITE, cuff: GREY, sole: SOLE, trim: WHITE },
  },
  { // Wednesday: a camel coat, candy-cane scarf and bobble hat
    hat: { kind: 'beanie' }, top: { cut: 'coat', closing: 'double' }, scarf: 'long', hands: 'mittens',
    boots: { shaft: 2.6, cuff: true },
    colours: { hat: CREAM, fold: CREAM, bob: RED, coat: CAMEL, scarf: CANDY, mitt: RED, legs: DENIM, boot: BROWN, cuff: CREAM, sole: SOLE, trim: ['#1c0f0c', '#4a2a1c', '#6e4028', '#3a1c12', '#b87c50'] },
  },
  { // Thursday: a fair isle sweater, pleated skirt and tall boots
    hat: { kind: 'beanie', bobble: false }, top: { cut: 'sweater', texture: 'fairisle' }, scarf: 'none', hands: 'bare',
    skirt: { length: 7, flare: 2.6, pattern: 'pleats' }, boots: { shaft: 6, cuff: false },
    colours: { hat: GREY, fold: GREY, bob: GREY, coat: WINE, skirt: GREY, legs: BLACK, boot: BLACK, cuff: BLACK, sole: SOLE, trim: CREAM },
  },
  { // Friday: a red coat with white fur
    hat: { kind: 'muffs' }, top: { cut: 'coat', closing: 'single', trim: 'fur' }, scarf: 'none', hands: 'mittens',
    boots: { shaft: 5.5, cuff: true },
    colours: { hat: WHITE, fold: GOLD, coat: RED, fluff: WHITE, mitt: WHITE, legs: WHITE, boot: BLACK, cuff: WHITE, sole: SOLE, trim: GOLD },
  },
  { // Saturday: a mustard puffer, headband and striped scarf
    hat: { kind: 'band' }, top: { cut: 'puffer', closing: 'zip', texture: 'quilt' }, scarf: 'long', hands: 'mittens',
    boots: { shaft: 3.4, cuff: true },
    colours: { hat: PINK, coat: MUSTARD, scarf: ['#5e2238', '#b05878', '#d98099', '#f2a8b8', '#fff4ea'], mitt: PINK, legs: DENIM, boot: CREAM, cuff: PINK, sole: SOLE, trim: BROWN },
  },
];

export const DAYS = LOOKS.length;

/** The look for a day of the week (0 is Sunday). */
export function lookFor(day) {
  const { colours, ...pieces } = LOOKS[((day % DAYS) + DAYS) % DAYS];
  return { ...pieces, palette: new Palette({ ...SELF, ...colours }) };
}
