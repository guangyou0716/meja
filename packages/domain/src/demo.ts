import type { ChoiceGroup, Shop } from './shop';

/*
 * Synthetic demo shop: a kopitiam with a drinks counter run by the shop and two food stalls
 * rented by tenants. Names and prices are made up.
 */

const temperature: ChoiceGroup = {
  id: 'temp',
  name: 'Hot or iced',
  min: 1,
  max: 1,
  options: [
    { id: 'hot', name: 'Hot', priceDelta: 0 },
    { id: 'ais', name: 'Iced (ais)', priceDelta: 30 }
  ]
};

const sugar: ChoiceGroup = {
  id: 'sugar',
  name: 'Sugar',
  min: 1,
  max: 1,
  options: [
    { id: 'normal', name: 'Normal', priceDelta: 0 },
    { id: 'kurang', name: 'Less sweet (kurang manis)', priceDelta: 0 },
    { id: 'kosong', name: 'No sugar (kosong)', priceDelta: 0 }
  ]
};

const milk: ChoiceGroup = {
  id: 'milk',
  name: 'Milk',
  min: 1,
  max: 1,
  options: [
    { id: 'susu', name: 'Condensed milk', priceDelta: 0 },
    { id: 'c', name: 'Evaporated milk (C)', priceDelta: 0 },
    { id: 'o', name: 'No milk (O)', priceDelta: -20 }
  ]
};

const takeaway: ChoiceGroup = {
  id: 'takeaway',
  name: 'Takeaway',
  min: 0,
  max: 1,
  options: [{ id: 'bungkus', name: 'Takeaway (bungkus)', priceDelta: 20 }]
};

export function demoShop(): Shop {
  return {
    stalls: [
      { id: 'drinks', name: 'Drinks counter', open: true },
      { id: 'nasi-lemak', name: 'Nasi Lemak Contoh', open: true },
      { id: 'ckt', name: 'Char Kuey Teow Contoh', open: true }
    ],
    items: [
      {
        id: 'kopi',
        stallId: 'drinks',
        name: 'Kopi',
        price: 180,
        choiceGroups: [temperature, milk, sugar, takeaway],
        soldOut: false
      },
      {
        id: 'teh-tarik',
        stallId: 'drinks',
        name: 'Teh tarik',
        price: 200,
        choiceGroups: [temperature, sugar, takeaway],
        soldOut: false
      },
      {
        id: 'milo',
        stallId: 'drinks',
        name: 'Milo',
        price: 280,
        choiceGroups: [temperature, sugar, takeaway],
        soldOut: false
      },
      {
        id: 'nasi-lemak-biasa',
        stallId: 'nasi-lemak',
        name: 'Nasi lemak',
        price: 450,
        choiceGroups: [
          {
            id: 'addons',
            name: 'Add-ons',
            min: 0,
            max: 2,
            options: [
              { id: 'telur-goreng', name: 'Fried egg', priceDelta: 150 },
              { id: 'ayam-goreng', name: 'Fried chicken', priceDelta: 550 },
              { id: 'sotong', name: 'Sambal squid', priceDelta: 600 }
            ]
          },
          takeaway
        ],
        soldOut: false
      },
      {
        id: 'ckt-biasa',
        stallId: 'ckt',
        name: 'Char kuey teow',
        price: 900,
        choiceGroups: [
          {
            id: 'spicy',
            name: 'Spicy',
            min: 1,
            max: 1,
            options: [
              { id: 'tak-pedas', name: 'Not spicy', priceDelta: 0 },
              { id: 'sikit', name: 'A little spicy', priceDelta: 0 },
              { id: 'pedas', name: 'Spicy', priceDelta: 0 }
            ]
          },
          {
            id: 'size',
            name: 'Size',
            min: 1,
            max: 1,
            options: [
              { id: 'biasa', name: 'Regular', priceDelta: 0 },
              { id: 'besar', name: 'Large', priceDelta: 300 }
            ]
          },
          takeaway
        ],
        soldOut: false
      }
    ],
    tables: Array.from({ length: 8 }, (_, i) => ({ id: `t${i + 1}`, label: `Table ${i + 1}` }))
  };
}
