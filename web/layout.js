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
    // front door of the house across the plaza, ahead of the camera at the start (right of the middle
    // road); the house behind the start point was too easy to miss
    outside: { at: [12.0, -23.0], r: 1.0, arrive: [12.0, -20.9] },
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
  // the east shops: the town door leads into the ground-floor lobby, where the player picks
  // the stairs (walk up to the landing) or the elevator to reach the upper floor
  lobby: {
    name: '상가 건물 1층',
    center: [70, 160], size: [12, 10],
    outside: { at: [31.3, 0], r: 1.1, arrive: [29.2, 0] },        // front door of the east shops
    inside:  { at: [71, 164.3], r: 0.7, arrive: [71, 163.0] },     // front door on the south wall
    enterText: '상가 건물 1층입니다. 계단과 엘리베이터 중 하나를 골라 위층으로 가세요',
    exitText: '건물 밖으로 나왔습니다',
  },
  upstairs: {
    name: '상가 건물 위층',
    center: [70, 140], size: [10, 8],
    outside: { at: [64.95, 156.0], r: 0.6, arrive: [64.95, 157.2] }, // top landing of the lobby stairs
    inside:  { at: [65.8, 139], r: 0.7, arrive: [67.6, 139] },     // stair door on the west wall
    enterText: '계단으로 3층에 올라왔습니다',
    exitText: '1층 계단 위입니다. 계단으로 내려가세요',
    exitTag: '계단으로 내려가기',
    entryTag: '3층으로',
  },
};

// the room whose floor contains (x, z), or null outside
export function roomAt(x, z) {
  for (const [id, r] of Object.entries(ROOMS)) {
    if (Math.abs(x - r.center[0]) <= r.size[0] / 2 && Math.abs(z - r.center[1]) <= r.size[1] / 2) return id;
  }
  return null;
}

// The lobby stairs (a Poly Pizza staircase model, interiors.js) run north from the foot at
// z = 162.5 up to the landing at z = 155.15..157.4, along the west wall. Standing on them lifts the player.
export const STAIRS = {
  x: [64.15, 65.75],          // width: west wall to the railing
  foot: 162.5,                // z of the bottom step
  top: 157.39,                // z where the top tread (= landing height) starts
  end: 155.15,                // north end of the landing (the north wall)
  height: 2.4,                // landing height in m
};

// The elevator on the lobby's east wall: walking into the ring calls it (interiors.js Doorways)
export const ELEVATOR = {
  name: '엘리베이터',
  at: [74.9, 158], r: 0.7,      // ring in front of the doors
  wall: [76, 158],              // centre of the doors on the east wall
  to: 'upstairs',
  text: '엘리베이터를 타고 3층에 올라왔습니다',
};

// height of the floor under (x, z): 0 everywhere except on the lobby stairs and landing
export function floorHeight(x, z) {
  const s = STAIRS;
  if (x < s.x[0] - 0.4 || x > s.x[1] + 0.4 || z < s.end || z > s.foot) return 0;
  if (z <= s.top) return s.height;
  return s.height * (s.foot - z) / (s.foot - s.top);
}
