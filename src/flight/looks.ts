/**
 * How each zone looks from the Seed Ark. Every flight is drawn from the zone being left to the zone being flown to
 * (the sky, the weather, the chart, the radio and the arrival all blend between the two), so any pair works. The
 * record is keyed by ZoneId: a new zone does not type-check until it has its look here.
 */
import type { ZoneId } from '../sim/zone';

export interface ZoneLook {
  name: string;
  /** the sky above the clouds near this zone */
  sky: { zenith: number; horizon: number; sun: number; cloudLit: number; cloudShade: number };
  light: { sun: number; environment: number; hemisphere: number; exposure: number };
  /** 0..1: snow in the air */
  snow: number;
  /** 0..1: rime on the hull and frost on the view */
  rime: number;
  /** 0..1: rain in the air and beading on the view */
  rain: number;
  /** what shows through a break in the cloud on a flight over water: the land's colour */
  land: number;
  /** where the zone sits on the crossing's chart (360 x 190) and its dot */
  chart: { x: number; y: number; color: string };
  /** the heading while flying here */
  heading: string;
  /** what comes through on the way here */
  call: { from: string; text: string };
  /** thrown up by the fans on its deck */
  dust: number;
  /** under the zone's name on arrival */
  arrival: string;
}

export const FLIGHT_LOOKS: Record<ZoneId, ZoneLook> = {
  basin: {
    name: 'Dust Basin',
    sky: { zenith: 0x35578f, horizon: 0xf2b36a, sun: 0xffc07a, cloudLit: 0xffd9a6, cloudShade: 0x8a6a7a },
    light: { sun: 3.2, environment: 0.9, hemisphere: 1.1, exposure: 1 },
    snow: 0,
    rime: 0,
    rain: 0,
    land: 0xa9784c,
    chart: { x: 62, y: 132, color: '#e0a860' },
    heading: 'Flying home to the Dust Basin',
    call: {
      from: 'SHIP LOG',
      text: 'Course set for the Dust Basin. Your machines kept working while you were away.',
    },
    dust: 0xc9a176,
    arrival: 'Home. Your machines kept working.',
  },
  frost: {
    name: 'Frost Spine',
    sky: { zenith: 0x123463, horizon: 0x86abd2, sun: 0xdfeaff, cloudLit: 0xcfdcf0, cloudShade: 0x42597e },
    light: { sun: 2.1, environment: 0.65, hemisphere: 0.6, exposure: 0.9 },
    snow: 1,
    rime: 1,
    rain: 0,
    land: 0xd3dfec,
    chart: { x: 292, y: 110, color: '#a8d8ff' },
    heading: 'Crossing to the Frost Spine',
    call: {
      from: 'RECORDED CALL · FROST SPINE MAST',
      text: '“Nine, this is Nine-One. Deck is clear. Dress warm.”',
    },
    dust: 0xeef5ff,
    arrival: 'The old coast. Extreme cold, indoors too.',
  },
  drowned: {
    name: 'Drowned City',
    sky: { zenith: 0x27495c, horizon: 0x9dbcae, sun: 0xffedc4, cloudLit: 0xd2ddcf, cloudShade: 0x47625f },
    light: { sun: 2.3, environment: 0.75, hemisphere: 0.8, exposure: 0.95 },
    snow: 0,
    rime: 0,
    rain: 1,
    land: 0x55724f,
    // north-west of the Frost Spine: the thaw river runs from there into the city
    chart: { x: 184, y: 56, color: '#6fd6c4' },
    heading: 'Crossing to the Drowned City',
    call: {
      from: 'RECORDED CALL · WARDEN 3',
      text: '“Nine, it’s Three. Set down on the ferry yard. It’s dry. Nothing below it is.”',
    },
    dust: 0xdcefee,
    arrival: 'The sunken city. The water is foul: stay out of it.',
  },
};
