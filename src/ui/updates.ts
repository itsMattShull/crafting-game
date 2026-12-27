/**
 * "What's new" on the start menu: one or two plain sentences per update, newest first. The menu shows the latest
 * three. Every change the player can notice adds its line at the top of this list in the same pull request
 * (Matt, 2026-12-23).
 */
export const UPDATES: string[] = [
  'Go inside eight places in the Drowned City, from the Ferry Terminal to the Signal Tower: rooftop walks, sunken halls, finds and three new Warden logs that open the way to the Glass Flats.',
  'The Drowned City has deep, foul water you can swim and dive in, a tide every 29 minutes, a Raft and a Skiff to steer and Float Decks to build on. Look out for rusted bridges, and dive for new materials, gear and higher-level machines.',
  'The Seed Ark now flies to the Drowned City and back. Restore Frost Spine to open the way, then pick a course on the flight chart: you follow the thaw river, come in past the sea gates and over the drowned towers, and set down on the old ferry yard, where a platform of your own will let you leave again.',
  'Third zone, the Drowned City: a flooded city of towers, rooftop plank walks, a viaduct and a great sea wall. Restore it and the water drains away, leaving green streets.',
  'Fixed falling through the map when taking a building apart, and a save stuck under the ground now loads in Vault Nine. Press F in the construction menu (Q) to take things apart without picking something to build first.',
  'Puffram, woolly little grazers with horns and feelers, live at the level 4 Animal Habitat, the Shearing Shed. Walk up slowly: rush them and they puff up. Tap E to stroke one, G to feed it Plant Fiber, and hold E on a full coat to shear it for Wool, which makes warmer Thermal Lining and a fleece rug.',
  'Fully restore the Frost Spine and its Deep Cold surges stop for good.',
  'The planet on the main menu now spins with every zone on it, and each one shows its own progress from your save as you restore it.',
  'Glimmer, a dog-sized companion, moves in with the level 3 Animal Habitat: a woven nest for indoors or out. It follows you, hunts for small finds and brings them home. E to stroke it, V to whistle.',
  'Far fewer freezes: starting up, first opening your pack or the flight chart, sprinting over new ground and flying between zones are all much smoother. The game now gets these ready behind the loading screen, which takes a couple of seconds longer.',
  'Frost Spine has places to explore: the Mast Station, the Engine Works, a sea barrier, an icebreaker, the buried town of Saltfall and two camps, with three Warden logs and finds inside. Most start sealed in ice: restore the zone to melt your way in.',
  'Frost Spine brings the cold: it fills the hazard meter even indoors, so open the heater crate and build an Ember Stove, then work up to bigger heaters. It also has four new materials, a Core Drill, a Melt Tower, Thermal Lining and a Grapple for the ice cliffs.',
  'The Seed Ark now flies you to the Frost Spine and back, with a warm cabin, a cargo hold and a lift-off, crossing and landing to watch. Board it at the Launch Platform; after the first trip each departure needs a small refit.',
  'A second zone is taking shape: Frost Spine, a frozen coast with sea ice, a glacier and ice cliffs under the northern lights, which thaws into rivers and tundra as you restore it. It has its own Vi, base and finds.',
  'You can now walk into the control booth beside the Launch Platform.',
  'You can now go inside the Lantern and climb its spiral stair to the lamp room and balcony, with something to find on the way up. The Pumphouse door, which was walled up inside, now lets you in.',
  'Smoother frame rate: Medium quality now holds 60 FPS on a GTX 1660 at 3440x1440, and the game no longer freezes for a moment the first time a landmark or machine comes into view. The FPS badge also shows the slowest recent frame ("low"), so hitches show up.',
  'New Hen Coop (Q, Life, level 2 Animal Habitat), buildable anywhere: dust hens peck, scratch and preen round it, cock their heads at you, run off flapping if you rush them and go in up the ramp at night. One hen comes at once and up to four join. Take Eggs and Feathers from its nest boxes, and cook eggs at the Kitchen into Fried Eggs, Potato & Egg Hash or Honey Egg Custard.',
  'New Animal Habitat (Q, Life): build it within 25 m of a Grass Spreader (green areas on the ground show where) and dune hoppers move in, one at once and up to four. They graze, wash their faces, dig and hop about, rear up to watch you, thump and bound away if you run at them and sleep on its straw at night.',
  'New Science Bench (Q, Industry): culture Bacteria from Algae and a Water Flask, then mix Fertilizer from Bacteria, plant fiber and compost. Fertilizer feeds the new Grow Cell Mk2 (two beds) and Farm Plot (four outdoor beds), which grow faster and give 2 to 3 food per bed.',
  'The Pollinator Hive now fills jars of Honey too. Build a Kitchen (Q, Life) to cook it with your crops into Honey Berry Tarts, Honey-Roast Potatoes and Stuffed Gourds, which fill you up more and leave you Well Fed. Food in your pack now shows as real pictures of each dish.',
  'New Take all button on caches, lockers and machines moves everything into your backpack. Items now close up with no empty gaps between them, and the game no longer goes full screen when you start. Close menus with Tab, E or a right click so you keep the mouse.',
  'The Algae Tower now spreads a damp green algae crust over the ground and rocks around it, clears the dust haze there and fills with Algae you can take out. Once the lake reaches it, the water turns green with floating algae.',
  'The to-do list now walks you through building: press Q for the build menu to place a Workbench, then a Solar Panel for power and your first Extractor.',
  'Build a Pollinator Hive within 20 m of a Flower Bloomer and its bees spread wildflowers across the ground around it. The Hive fills with Seeds you can take out, and crops and Nursery trees near it grow a quarter faster.',
  "Three machines now do their job. The Terra Scanner finds buried caches (they stay hidden until it does), the Assembler keeps making the part you pick from the storage next to it, and the Mender's Bench upgrades your Pack, Breather, Reclaimer and Shovel.",
  'Furnish your base (Q, Furnishing) with a Bed you wake up at after blacking out, lamps and light posts (E switches them), a table, chair, shelf, rug, plant pot, banner and log frame, and add Windows to outside walls. Nights are shorter too, about 5 minutes.',
  'The Sapling Nursery now plants a grove of up to 12 trees that grow from saplings, and grown trees drop seed pods. Living trees only come from Nurseries, while the old dead trees, shrubs and logs slowly green over as the basin heals.',
  'Craft a Compass at the Workbench to get a heading strip showing home, places you have been and your beacons. Build Beacons (Q, Logistics) and press E on one to name it and pick its colour.',
  'If you black out, your pack drops as a bag where you fell and you wake in the Vault. Follow the amber light to get your things back.',
  "Gear upgrades: make a bigger Pack, a Cooling Canteen and the Breather Mk2 at the Workbench as the basin's Vi rises, and look for gear in the Warden caches outside each landmark.",
  "A card now pops up when the basin's Vi unlocks new blueprints, naming each one and its level. Press Q to build them.",
  'Drag and drop to sort your backpack, caches, lockers and machines: drop an item on any slot to put it there, or on another item to swap them. Your sorting is saved.',
  'A tidier screen: the to-do list shows the next 3 steps, and only the FPS stays at the top right (F3 for the details).',
  'Find the three Warden logs at the Pumphouse, the Bone Orchard and the Vault Annex, and restore the basin to 4 MVi, to build the Seed Ark on the Launch Platform.',
  'New Destroyer machine: put in things you don\'t need and press Destroy, or turn on "Destroy when full". It needs Cobalt Ore, found only around the Pumphouse.',
  'The Water Condenser now fills Water Flasks you can take out. Building it, the Vi and Energy screens, or later machines takes Sea Glass, found only around the Lantern.',
  'Press F with Reclaimer to toggle flashlight.',
  'The Workbench, Compost Bin and Grow Cell now use Storage lockers standing right next to them.',
  'The Workbench makes Salvaged Alloy from 3 scrap metal and 1 dust silica.',
];

export const LATEST_UPDATES = UPDATES.slice(0, 3);
