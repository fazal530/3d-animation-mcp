import type { Group, Mesh } from 'three';

export declare const DOG_COLORS: Record<
  'fur' | 'furDark' | 'furLight' | 'black' | 'white' | 'collar' | 'tag' | 'tongue' | 'grass' | 'soil',
  string
>;

export interface DogLeg {
  pivot: Group;
  front: boolean;
  side: 1 | -1;
}

export interface Dog {
  root: Group;
  head: Group;
  tail: Group;
  legs: DogLeg[];
}

export declare function createDog(colors?: typeof DOG_COLORS): Dog;

export declare function createTile(
  width?: number,
  depth?: number,
  colors?: typeof DOG_COLORS,
): { root: Group; soil: Mesh; grass: Mesh };
