import type { ChoiceGroup, Shop } from './shop';

/*
 * Synthetic demo shop: a kopitiam with a drinks counter run by the shop and two food stalls
 * rented by tenants. Names and prices are made up. Malay / Chinese names are the shop's own
 * translations; a name that is the same in Malay (Kopi, Teh tarik...) has no `ms` entry.
 */

const temperature: ChoiceGroup = {
  id: 'temp',
  name: 'Hot or iced',
  names: { ms: 'Panas atau sejuk', zh: '热或冰' },
  min: 1,
  max: 1,
  options: [
    { id: 'hot', name: 'Hot', names: { ms: 'Panas', zh: '热' }, priceDelta: 0 },
    { id: 'ais', name: 'Iced (ais)', names: { ms: 'Ais', zh: '冰 (ais)' }, priceDelta: 30 }
  ]
};

const sugar: ChoiceGroup = {
  id: 'sugar',
  name: 'Sugar',
  names: { ms: 'Gula', zh: '糖' },
  min: 1,
  max: 1,
  options: [
    { id: 'normal', name: 'Normal', names: { ms: 'Biasa', zh: '正常' }, priceDelta: 0 },
    {
      id: 'kurang',
      name: 'Less sweet (kurang manis)',
      names: { ms: 'Kurang manis', zh: '少甜 (kurang manis)' },
      priceDelta: 0
    },
    {
      id: 'kosong',
      name: 'No sugar (kosong)',
      names: { ms: 'Kosong (tanpa gula)', zh: '无糖 (kosong)' },
      priceDelta: 0
    }
  ]
};

const milk: ChoiceGroup = {
  id: 'milk',
  name: 'Milk',
  names: { ms: 'Susu', zh: '奶' },
  min: 1,
  max: 1,
  options: [
    { id: 'susu', name: 'Condensed milk', names: { ms: 'Susu pekat', zh: '炼奶' }, priceDelta: 0 },
    {
      id: 'c',
      name: 'Evaporated milk (C)',
      names: { ms: 'Susu cair (C)', zh: '淡奶 (C)' },
      priceDelta: 0
    },
    {
      id: 'o',
      name: 'No milk (O)',
      names: { ms: 'Tanpa susu (O)', zh: '不加奶 (O)' },
      priceDelta: -20
    }
  ]
};

const takeaway: ChoiceGroup = {
  id: 'takeaway',
  name: 'Takeaway',
  names: { ms: 'Bungkus', zh: '打包' },
  min: 0,
  max: 1,
  options: [
    {
      id: 'bungkus',
      name: 'Takeaway (bungkus)',
      names: { ms: 'Bungkus', zh: '打包 (bungkus)' },
      priceDelta: 20
    }
  ]
};

export function demoShop(): Shop {
  return {
    stalls: [
      {
        id: 'drinks',
        name: 'Drinks counter',
        names: { ms: 'Kaunter minuman', zh: '饮料柜台' },
        open: true
      },
      { id: 'nasi-lemak', name: 'Nasi Lemak Contoh', open: true },
      { id: 'ckt', name: 'Char Kuey Teow Contoh', open: true }
    ],
    items: [
      {
        id: 'kopi',
        stallId: 'drinks',
        name: 'Kopi',
        names: { zh: '咖啡 (Kopi)' },
        price: 180,
        choiceGroups: [temperature, milk, sugar, takeaway],
        soldOut: false
      },
      {
        id: 'teh-tarik',
        stallId: 'drinks',
        name: 'Teh tarik',
        names: { zh: '拉茶 (Teh tarik)' },
        price: 200,
        choiceGroups: [temperature, sugar, takeaway],
        soldOut: false
      },
      {
        id: 'milo',
        stallId: 'drinks',
        name: 'Milo',
        names: { zh: '美禄 (Milo)' },
        price: 280,
        choiceGroups: [temperature, sugar, takeaway],
        soldOut: false
      },
      {
        id: 'nasi-lemak-biasa',
        stallId: 'nasi-lemak',
        name: 'Nasi lemak',
        names: { zh: '椰浆饭 (Nasi lemak)' },
        price: 450,
        choiceGroups: [
          {
            id: 'addons',
            name: 'Add-ons',
            names: { ms: 'Tambahan', zh: '加料' },
            min: 0,
            max: 2,
            options: [
              {
                id: 'telur-goreng',
                name: 'Fried egg',
                names: { ms: 'Telur goreng', zh: '煎蛋' },
                priceDelta: 150
              },
              {
                id: 'ayam-goreng',
                name: 'Fried chicken',
                names: { ms: 'Ayam goreng', zh: '炸鸡' },
                priceDelta: 550
              },
              {
                id: 'sotong',
                name: 'Sambal squid',
                names: { ms: 'Sotong sambal', zh: '参巴苏东' },
                priceDelta: 600
              }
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
        names: { zh: '炒粿条 (Char kuey teow)' },
        price: 900,
        choiceGroups: [
          {
            id: 'spicy',
            name: 'Spicy',
            names: { ms: 'Pedas', zh: '辣度' },
            min: 1,
            max: 1,
            options: [
              {
                id: 'tak-pedas',
                name: 'Not spicy',
                names: { ms: 'Tak pedas', zh: '不辣' },
                priceDelta: 0
              },
              {
                id: 'sikit',
                name: 'A little spicy',
                names: { ms: 'Pedas sikit', zh: '小辣' },
                priceDelta: 0
              },
              { id: 'pedas', name: 'Spicy', names: { ms: 'Pedas', zh: '辣' }, priceDelta: 0 }
            ]
          },
          {
            id: 'size',
            name: 'Size',
            names: { ms: 'Saiz', zh: '份量' },
            min: 1,
            max: 1,
            options: [
              { id: 'biasa', name: 'Regular', names: { ms: 'Biasa', zh: '普通' }, priceDelta: 0 },
              { id: 'besar', name: 'Large', names: { ms: 'Besar', zh: '大份' }, priceDelta: 300 }
            ]
          },
          takeaway
        ],
        soldOut: false
      }
    ],
    tables: Array.from({ length: 8 }, (_, i) => ({
      id: `t${i + 1}`,
      label: `Table ${i + 1}`,
      names: { ms: `Meja ${i + 1}`, zh: `${i + 1} 号桌` }
    }))
  };
}
