// Where the shelters are: plain numbers only (no three.js), shared by stages.js and interiors.js.
//
// The starter town's buildings have no insides, so each shelter is a separate room built far
// from the town (z = 140, outside the 160 m ground). Walking into an entrance (a ring in
// front of a door or the subway stairs) fades to black and moves the player into the room;
// the room's exit brings the player back out in front of the entrance.
//
//   room.center [x, z], room.size [width (x), depth (z)]   the floor area, also the "place" box
//   outside: { at, r, arrive }   entrance ring in the town, and where the player stands after leaving
//   inside:  { at, r, arrive }   exit spot in the room, and where the player stands after entering
//   enterText / exitText          shown while the screen is black

export const ROOMS = {
  home: {
    name: '집',
    center: [-70, 140], size: [8, 8],
    outside: { at: [-1.3, 23.0], r: 1.0, arrive: [-1.3, 20.9] },     // front door of the house north of the plaza
    inside:  { at: [-71, 143.3], r: 0.7, arrive: [-71, 142.0] },  // front door on the south wall
    enterText: '집 안으로 들어왔습니다',
    exitText: '집 밖으로 나왔습니다',
  },
  underground: {
    name: '지하 대피소',
    center: [0, 140], size: [19.4, 17.0],
    outside: { at: [-27.3, 0], r: 1.0, arrive: [-25.5, 0] },      // subway entrance in front of the west shops
    inside:  { at: [-5.0, 133.2], r: 0.8, arrive: [-5.0, 135.3] }, // foot of the stairs, north-west corner
    enterText: '계단으로 지하 대피소에 내려왔습니다',
    exitText: '계단으로 지상에 올라왔습니다',
  },
  upstairs: {
    name: '상가 건물 위층',
    center: [70, 140], size: [10, 8],
    outside: { at: [31.3, 0], r: 1.1, arrive: [29.2, 0] },        // front door of the east shops
    inside:  { at: [65.8, 139], r: 0.7, arrive: [67.6, 139] },     // stair landing on the west wall
    enterText: '계단으로 3층에 올라왔습니다 (엘리베이터는 쓰지 않습니다)',
    exitText: '계단으로 내려와 건물 밖으로 나왔습니다',
  },
};

// the room whose floor contains (x, z), or null outside
export function roomAt(x, z) {
  for (const [id, r] of Object.entries(ROOMS)) {
    if (Math.abs(x - r.center[0]) <= r.size[0] / 2 && Math.abs(z - r.center[1]) <= r.size[1] / 2) return id;
  }
  return null;
}
