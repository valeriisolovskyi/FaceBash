/**
 * Data-driven fighter + costume definitions. A new fighter or alternate
 * costume is just another entry here: the generator reads the palette and
 * the runtime reads materials/stance from it.
 */

export interface CostumePalette {
  skin: string
  hair: string
  lips: string
  iris: string
  top: string
  pants: string
  belt: string
  buckle: string
  boots: string
  sole: string
  laces: string
  gloves: string
  gloveCuff: string
  wrapStripe: string
  headband: string
}

export interface CostumeDefinition {
  id: string
  name: string
  palette: CostumePalette
}

export interface FighterDefinition {
  id: string
  displayName: string
  costume: CostumeDefinition
}

export const BRAWLER_CLASSIC: CostumeDefinition = {
  id: 'classic',
  name: 'Street Classic',
  palette: {
    skin: '#c28a66',
    hair: '#1c1510',
    lips: '#9a5a4c',
    iris: '#5a3a22',
    top: '#e6e1d6',
    pants: '#26324a',
    belt: '#3a2618',
    buckle: '#b9b4a8',
    boots: '#4a3022',
    sole: '#1d1c1b',
    laces: '#2a211b',
    gloves: '#a3191c',
    gloveCuff: '#1b1b1d',
    wrapStripe: '#e8e4da',
    headband: '#b8161c',
  },
}

export const DEFAULT_FIGHTER: FighterDefinition = {
  id: 'brawler',
  displayName: 'Brawler',
  costume: BRAWLER_CLASSIC,
}

/** Stable key used to cache generated geometry. */
export const fighterKey = (f: FighterDefinition) => `${f.id}:${f.costume.id}`
