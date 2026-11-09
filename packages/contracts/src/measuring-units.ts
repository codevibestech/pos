/** Item entry choices. The item API also accepts existing business-specific units. */
export const ITEM_MEASURING_UNITS = ([
  ['ACS', 'Accessories'], ['BAR', 'Barn'], ['BRL', 'Barrel'], ['BTH', 'Batch'],
  ['BOU', 'Billions Of Units'], ['BLISTER', 'Blister'], ['BOLUS', 'Bolus'], ['BK', 'Book'],
  ['BOX', 'Box'], ['BTL', 'Bottle'], ['CTN', 'Carton'], ['CMS', 'Centimetres'],
  ['DOZ', 'Dozen'], ['FT', 'Feet'], ['GMS', 'Grams'], ['KGS', 'Kilograms'],
  ['LTR', 'Litres'], ['MTR', 'Metres'], ['MLT', 'Millilitres'], ['NOS', 'Numbers'],
  ['PAC', 'Pack'], ['PRS', 'Pairs'], ['PCS', 'Pieces'], ['ROL', 'Roll'],
  ['SET', 'Set'], ['SQF', 'Square Feet'], ['SQM', 'Square Metres'], ['UNT', 'Units'],
] as const).map(([id, name]) => ({ id, label: `${name} (${id})` }));
