import type { Group, Mesh } from 'three';

export interface Leg {
  pivot: Group;
  front: boolean;
  side: 1 | -1;
}
export interface Critter {
  root: Group;
  body: Group;
  head: Group;
  legs: Leg[];
}
export declare function createHen(color?: string): Critter;
export declare function createSheep(): Critter;
export declare function createCat(color?: string): Critter & { tail: Group };
export declare function createButterfly(color: string): { root: Group; wings: { pivot: Group; side: 1 | -1 }[] };
export declare function createFirefly(): { root: Group; glow: Mesh };
export declare function createFish(): { root: Group };
export declare function createRipple(): Mesh;
