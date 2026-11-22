items = [
  ('demo-1', 'APP-001', 'Merino Wool Crewneck', 'Apparel', 89.0, 38.0, 340, 112, 7, 48, 104, 'Nordic Yarns Co.'),
  ('demo-2', 'APP-002', 'Slim-Fit Cotton Chino', 'Apparel', 64.0, 26.0, 280, 95, 7, 42, 90, 'Loom & Craft Ltd.'),
  ('demo-3', 'APP-003', 'Classic Denim Jacket', 'Apparel', 110.0, 48.0, 190, 68, 10, 35, 84, 'Heritage Indigo Co.'),
  ('demo-4', 'APP-004', 'Performance Running Tee', 'Apparel', 36.0, 12.0, 520, 184, 5, 65, 131, 'AeroActive Global'),
  ('demo-5', 'APP-005', 'Waterproof Trench Coat', 'Apparel', 175.0, 72.0, 110, 46, 12, 28, 67, 'St. James Outerwear'),
  ('demo-6', 'ELE-101', 'Active ANC Wireless Headphones', 'Electronics', 149.0, 74.0, 210, 78, 8, 38, 83, 'SonicWave Technologies'),
  ('demo-7', 'ELE-102', 'Smart Qi2 Charging Station', 'Electronics', 45.0, 18.0, 460, 142, 6, 54, 115, 'VoltMatrix Systems'),
  ('demo-8', 'ELE-103', 'Ultra-Wide 4K Monitor', 'Electronics', 380.0, 220.0, 85, 32, 14, 22, 54, 'PixelView Displays'),
  ('demo-9', 'ELE-104', 'Compact Bluetooth Speaker', 'Electronics', 59.0, 25.0, 390, 120, 6, 46, 97, 'Acoustix Sound'),
  ('demo-10', 'ELE-105', 'Mechanical Keyboard (RGB)', 'Electronics', 115.0, 52.0, 175, 58, 9, 32, 69, 'KeyCraft Dynamics'),
  ('demo-11', 'HOM-201', 'Ceramic Non-Stick Skillet', 'Home & Kitchen', 52.0, 21.0, 310, 88, 7, 40, 84, 'CulinaryForge Ltd.'),
  ('demo-12', 'HOM-202', 'Pour-Over Gooseneck Kettle', 'Home & Kitchen', 42.0, 17.0, 260, 74, 6, 34, 66, 'BaristaCraft Tools'),
  ('demo-13', 'HOM-203', 'Minimalist LED Desk Lamp', 'Home & Kitchen', 68.0, 29.0, 230, 64, 8, 30, 67, 'LumenStudio Design'),
  ('demo-14', 'HOM-204', 'Organic Bamboo Knife Block', 'Home & Kitchen', 34.0, 13.0, 410, 106, 5, 44, 82, 'GreenHaven Home'),
  ('demo-15', 'HOM-205', 'Double-Wall French Press', 'Home & Kitchen', 38.0, 15.0, 350, 92, 6, 38, 77, 'RoastMaster Goods'),
  ('demo-16', 'HBY-301', 'Hyaluronic Hydrating Serum', 'Health & Beauty', 28.0, 9.0, 620, 210, 4, 72, 132, 'DermaPure Labs'),
  ('demo-17', 'HBY-302', 'Botanical Face Cleanser', 'Health & Beauty', 22.0, 7.5, 580, 195, 4, 68, 124, 'FloraNaturals'),
  ('demo-18', 'HBY-303', 'Mineral SPF 50 Sunscreen', 'Health & Beauty', 26.0, 8.0, 490, 168, 5, 58, 118, 'SolarShield Skin'),
  ('demo-19', 'HBY-304', 'Smart Sonic Electric Brush', 'Health & Beauty', 79.0, 34.0, 240, 72, 8, 32, 73, 'OrthoDent Systems'),
  ('demo-20', 'HBY-305', 'Aromatherapy Reed Diffuser', 'Health & Beauty', 32.0, 11.0, 430, 118, 5, 45, 87, 'ScentZenith Co.'),
  ('demo-21', 'GRC-401', 'Single-Origin Coffee Beans (1kg)', 'Gourmet & Groceries', 24.0, 11.0, 740, 260, 4, 86, 160, 'Andean Harvest Co.'),
  ('demo-22', 'GRC-402', 'Cold-Pressed EV Olive Oil (750ml)', 'Gourmet & Groceries', 19.5, 9.2, 510, 154, 5, 52, 107, 'Hellas Estate Oils'),
  ('demo-23', 'GRC-403', 'Artisanal Sourdough Cracker Box', 'Gourmet & Groceries', 8.5, 3.4, 880, 310, 3, 95, 161, 'GrainMill Artisan'),
  ('demo-24', 'GRC-404', 'Matcha Ceremonial Grade (100g)', 'Gourmet & Groceries', 31.0, 14.0, 320, 84, 6, 36, 72, 'Kyoto Leaf Imports'),
  ('demo-25', 'GRC-405', 'Raw Wildflower Honey (500g)', 'Gourmet & Groceries', 14.0, 6.0, 460, 138, 5, 48, 97, 'MeadowPure Apiaries')
]

for id_, sku, name, cat, eur_p, eur_c, stock, vel, lt, ss, rop, sup in items:
    inr_p = round(eur_p * 90.25, 2)
    inr_c = round(eur_c * 90.25, 2)
    print(f'  {{ id: "{id_}", sku: "{sku}", name: "{name}", category: "{cat}", basePriceINR: {inr_p}, costINR: {inr_c}, currentStock: {stock}, velocity14d: {vel}, leadTimeDays: {lt}, safetyStock: {ss}, reorderLevel: {rop}, supplierName: "{sup}", isUserAdded: false }},')

