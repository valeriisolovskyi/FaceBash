/** Atmosphere per arena for the street environment (sky, light, wetness). */
export interface EnvTheme {
  skyTop: string
  skyHorizon: string
  /** Light-pollution glow near the horizon. */
  skyGlow: string
  skyline: string
  windowGlow: string[]
  /** Key light (street floodlight) colour / intensity. */
  key: string
  keyIntensity: number
  rim: string
  hemiSky: string
  hemiGround: string
  hemiIntensity: number
  /** Lamp + string-light bulb colour. */
  lamp: string
  /** 0 dry .. 1 rain-soaked. */
  wet: number
  /** Fighter rim colour. */
  fighterRim: string
  fog: string
  fogNear: number
  fogFar: number
  /** Key light offset from the player (sun / floodlight direction). */
  keyOffset?: [number, number, number]
}

export const ENV_THEMES: Record<string, EnvTheme> = {
  courtyard: {
    // autumn golden hour: low warm sun, cool sky, first windows lit
    skyTop: '#3d5f8f',
    skyHorizon: '#e8a070',
    skyGlow: '#ffb060',
    skyline: '#4a4a58',
    windowGlow: ['#ffcf8a', '#ffe2b0', '#fff1c8', '#ffb870'],
    key: '#ffbe82',
    keyIntensity: 3.1,
    rim: '#9ec2ff',
    hemiSky: '#a9bedb',
    hemiGround: '#5a4630',
    hemiIntensity: 0.85,
    lamp: '#ffc27a',
    wet: 0.35,
    fighterRim: '#ffcf9e',
    fog: '#c09a82',
    fogNear: 30,
    fogFar: 110,
    keyOffset: [-7, 5, 5],
  },
  pit: {
    skyTop: '#07080e',
    skyHorizon: '#2a1c22',
    skyGlow: '#ff7a3a',
    skyline: '#0d0d14',
    windowGlow: ['#ffcf8a', '#ffb060', '#fff1c8', '#9ad0ff'],
    key: '#ffd2a0',
    keyIntensity: 2.6,
    rim: '#6fa8ff',
    hemiSky: '#6a7898',
    hemiGround: '#2a1a12',
    hemiIntensity: 0.55,
    lamp: '#ffb25c',
    wet: 0.25,
    fighterRim: '#ffae6a',
    fog: '#1a1418',
    fogNear: 22,
    fogFar: 95,
  },
  rooftop: {
    skyTop: '#06040f',
    skyHorizon: '#2a1240',
    skyGlow: '#ff3fa8',
    skyline: '#0e0a1c',
    windowGlow: ['#ff9ad8', '#9ae8ff', '#fff1c8', '#c7a0ff'],
    key: '#d8d0ff',
    keyIntensity: 2.3,
    rim: '#2be4ff',
    hemiSky: '#6a5a9a',
    hemiGround: '#1a0f24',
    hemiIntensity: 0.5,
    lamp: '#ff7ad0',
    wet: 0.9,
    fighterRim: '#5fe8ff',
    fog: '#140c22',
    fogNear: 20,
    fogFar: 90,
  },
  foundry: {
    skyTop: '#0a0604',
    skyHorizon: '#3a1a0a',
    skyGlow: '#ff8a1c',
    skyline: '#120a06',
    windowGlow: ['#ffb060', '#ff8a3a', '#ffd9a0'],
    key: '#ffc080',
    keyIntensity: 2.7,
    rim: '#ffd27a',
    hemiSky: '#8a6040',
    hemiGround: '#2a140a',
    hemiIntensity: 0.55,
    lamp: '#ff9a40',
    wet: 0.1,
    fighterRim: '#ffb060',
    fog: '#1e120a',
    fogNear: 20,
    fogFar: 85,
  },
  shrine: {
    skyTop: '#1a2a44',
    skyHorizon: '#c88a6a',
    skyGlow: '#ffd2a0',
    skyline: '#223040',
    windowGlow: ['#ffe2b0', '#fff1c8'],
    key: '#ffe6c0',
    keyIntensity: 2.8,
    rim: '#9fd3ff',
    hemiSky: '#9fb8d8',
    hemiGround: '#3a3028',
    hemiIntensity: 0.75,
    lamp: '#ffe2b0',
    wet: 0.4,
    fighterRim: '#bfe0ff',
    fog: '#4a4a58',
    fogNear: 18,
    fogFar: 80,
  },
}

export const envTheme = (id: string) => ENV_THEMES[id] ?? ENV_THEMES.pit
