// Who lives where. `ft` = the water level (feet above MLLW) below which that band is out of the water.
// Heights are representative zone heights for illustration, not a survey of Moss Beach.
// Zones follow the Friends of Fitzgerald Marine Reserve tide-zone guide; band heights follow Stanford SeaNet.
export const SPECIES = [
  { key: 'periwinkle', name: 'Periwinkle', latin: 'Littorina sp.', zone: 'Splash', ft: 5.8, n: 14, fact: 'A thick shell and a slowed metabolism let it sit dry for days.' },
  { key: 'limpet', name: 'Fingered limpet', latin: 'Lottia digitalis', zone: 'Splash', ft: 5.2, n: 12, fact: 'Clamps down to seal in water, then grazes algae when the sea returns.' },
  { key: 'barnacle', name: 'Acorn barnacle', latin: 'Balanus glandula', zone: 'Splash', ft: 4.6, n: 16, fact: 'A crustacean glued head-down inside its own limestone fort.' },
  { key: 'turban', name: 'Black turban snail', latin: 'Tegula funebralis', zone: 'High', ft: 3.8, n: 14, fact: 'Shuts a horny trapdoor to carry its own water through low tide.' },
  { key: 'hermit', name: 'Hermit crab', latin: 'Pagurus samuelis', zone: 'High', ft: 3.1, n: 8, fact: 'A “snail” that suddenly sprints is usually this crab in a borrowed shell.' },
  { key: 'aggregating', name: 'Aggregating anemone', latin: 'Anthopleura elegantissima', zone: 'Mid', ft: 2.3, n: 9, fact: 'Splits itself in two to make clones. Please don’t poke: it needs that water.' },
  { key: 'mussel', name: 'California mussel', latin: 'Mytilus californianus', zone: 'Mid', ft: 1.8, n: 9, fact: 'Holds on with byssus threads and clamps shut as the tide drops.' },
  { key: 'sculpin', name: 'Tidepool sculpin', latin: 'Oligocottus maculosus', zone: 'Mid', ft: 1.3, n: 5, fact: 'The common tidepool fish. Wait quietly; you notice it only when it moves.' },
  { key: 'ochre', name: 'Ochre sea star', latin: 'Pisaster ochraceus', zone: 'Mid', ft: 0.7, n: 7, fact: 'Pries mussels open with hundreds of tube feet.' },
  { key: 'green', name: 'Giant green anemone', latin: 'Anthopleura xanthogrammica', zone: 'Low', ft: 0.2, n: 6, fact: 'Its green comes partly from algae living inside its tissue.' },
  { key: 'kelpcrab', name: 'Kelp crab', latin: 'Pugettia producta', zone: 'Low', ft: -0.3, n: 4, fact: 'Long legs, kelp-coloured, hiding under surfgrass.' },
  { key: 'urchin', name: 'Purple sea urchin', latin: 'Strongylocentrotus purpuratus', zone: 'Low', ft: -0.6, n: 8, fact: 'Carves its own burrow into the soft reef rock.' },
  { key: 'lemon', name: 'Sea lemon', latin: 'Peltodoris nobilis', zone: 'Low', ft: -0.9, n: 3, fact: 'A bright yellow sea slug that only the deepest lows give away.' },
];

/** A species counts as findable once the water is below its band. */
export const uncovered = (level) => SPECIES.filter((s) => s.ft > level);
