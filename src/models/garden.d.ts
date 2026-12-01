import type { Group, Mesh, MeshLambertMaterial, Object3D } from 'three';

export declare const GARDEN_W: number;
export declare const GARDEN_D: number;

export interface Station {
  pos: [number, number];
  /** Facing angle (radians, model faces +X at 0). */
  yaw?: number;
  /** Point to face instead of a fixed yaw. */
  look?: [number, number];
  /** Seat height when sitting. */
  seat?: number;
}

export type StationName = 'mat' | 'bench' | 'treeA' | 'treeB' | 'flowers' | 'pond' | 'door' | 'parents' | 'lawn';

export declare function createGarden(): {
  ground: Object3D[];
  props: Object3D[];
  stations: Record<StationName, Station>;
  /** Where the mother [0] and father [1] sit on the cottage porch. */
  parentSeats: (Station & { yaw: number })[];
  birds: Group[];
  trees: Group[];
  flowerBed: Group;
  flowers: Group[];
  windowMat: MeshLambertMaterial;
};

export type { Mesh };
