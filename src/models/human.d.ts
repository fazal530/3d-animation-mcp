import type { Group, Mesh, MeshLambertMaterial } from 'three';

export declare const HUMAN_COLORS: Record<string, string>;
export declare const HIP_HEIGHT: number;
export declare const LEG_LENGTH: number;

export interface HumanRig {
  root: Group;
  pelvis: Group;
  torso: Group;
  head: Group;
  legs: { hip: Group; knee: Group; side: 1 | -1 }[];
  arms: Group[];
  hands: Group[];
  props: { book: Mesh; fruit: Mesh; can: Mesh; broom: Group };
  beardMaterial: MeshLambertMaterial;
  skirt: Group | null;
  eyes: Mesh[];
}

export declare function createHuman(colors?: Record<string, string>, options?: { style?: 'man' | 'woman' | 'boy' }): HumanRig;
export declare function fitDress(rig: HumanRig): void;
export declare function setAge(rig: HumanRig, t: number, colors?: Record<string, string>): void;
