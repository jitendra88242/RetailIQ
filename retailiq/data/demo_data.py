"""
RetailIQ Demo Data Generator.

Provides reproducible, synthetic transactional and catalog data for
demonstrating dashboard capabilities, validating layout components,
and establishing a baseline before ML integration.

NOTE: All data produced by this module is purely illustrative and synthetic.
"""

from __future__ import annotations

import datetime
from typing import Dict, List
import numpy as np
import pandas as pd

# Product Catalog Definition
CATALOG: List[Dict[str, any]] = [
    # Apparel
    {"sku": "APP-001", "name": "Merino Wool Crewneck", "category": "Apparel", "base_price": 89.00, "cost": 38.00},
    {"sku": "APP-002", "name": "Slim-Fit Cotton Chino", "category": "Apparel", "base_price": 64.00, "cost": 26.00},
    {"sku": "APP-003", "name": "Classic Denim Jacket", "category": "Apparel", "base_price": 110.00, "cost": 48.00},
    {"sku": "APP-004", "name": "Performance Running Tee", "category": "Apparel", "base_price": 36.00, "cost": 12.00},
    {"sku": "APP-005", "name": "Waterproof Trench Coat", "category": "Apparel", "base_price": 175.00, "cost": 72.00},
    
    # Electronics
    {"sku": "ELE-101", "name": "Active ANC Wireless Headphones", "category": "Electronics", "base_price": 149.00, "cost": 74.00},
    {"sku": "ELE-102", "name": "Smart Qi2 Charging Station", "category": "Electronics", "base_price": 45.00, "cost": 18.00},
    {"sku": "ELE-103", "name": "Ultra-Wide 4K Monitor", "category": "Electronics", "base_price": 380.00, "cost": 220.00},
    {"sku": "ELE-104", "name": "Compact Bluetooth Speaker", "category": "Electronics", "base_price": 59.00, "cost": 25.00},
    {"sku": "ELE-105", "name": "Mechanical Keyboard (RGB)", "category": "Electronics", "base_price": 115.00, "cost": 52.00},
    
    # Home & Kitchen
    {"sku": "HOM-201", "name": "Ceramic Non-Stick Skillet", "category": "Home & Kitchen", "base_price": 52.00, "cost": 21.00},
    {"sku": "HOM-202", "name": "Pour-Over Gooseneck Kettle", "category": "Home & Kitchen", "base_price": 42.00, "cost": 17.00},
    {"sku": "HOM-203", "name": "Minimalist LED Desk Lamp", "category": "Home & Kitchen", "base_price": 68.00, "cost": 29.00},
    {"sku": "HOM-204", "name": "Organic Bamboo Knife Block", "category": "Home & Kitchen", "base_price": 34.00, "cost": 13.00},
    {"sku": "HOM-205", "name": "Double-Wall French Press", "category": "Home & Kitchen", "base_price": 38.00, "cost": 15.00},
    
    # Health & Beauty
    {"sku": "HBY-301", "name": "Hyaluronic Hydrating Serum", "category": "Health & Beauty", "base_price": 28.00, "cost": 9.00},
    {"sku": "HBY-302", "name": "Botanical Face Cleanser", "category": "Health & Beauty", "base_price": 22.00, "cost": 7.50},
    {"sku": "HBY-303", "name": "Mineral SPF 50 Sunscreen", "category": "Health & Beauty", "base_price": 26.00, "cost": 8.00},
    {"sku": "HBY-304", "name": "Smart Sonic Electric Brush", "category": "Health & Beauty", "base_price": 79.00, "cost": 34.00},
    {"sku": "HBY-305", "name": "Aromatherapy Reed Diffuser", "category": "Health & Beauty", "base_price": 32.00, "cost": 11.00},
    
    # Gourmet & Groceries
    {"sku": "GRC-401", "name": "Single-Origin Coffee Beans (1kg)", "category": "Gourmet & Groceries", "base_price": 24.00, "cost": 11.00},
    {"sku": "GRC-402", "name": "Cold-Pressed EV Olive Oil (750ml)", "category": "Gourmet & Groceries", "base_price": 19.50, "cost": 9.20},
    {"sku": "GRC-403", "name": "Artisanal Sourdough Cracker Box", "category": "Gourmet & Groceries", "base_price": 8.50, "cost": 3.40},
    {"sku": "GRC-404", "name": "Matcha Ceremonial Grade (100g)", "category": "Gourmet & Groceries", "base_price": 31.00, "cost": 14.00},
    {"sku": "GRC-405", "name": "Raw Wildflower Honey (500g)", "category": "Gourmet & Groceries", "base_price": 14.00, "cost": 6.00},
]

CHANNELS = ["In-Store Flagship", "Online Direct", "Mobile App", "Click & Collect"]
CHANNEL_WEIGHTS = [0.38, 0.32, 0.20, 0.10]

CUSTOMER_SEGMENTS = ["Retail Consumer", "Loyalty Member", "Wholesale Buyer"]
SEGMENT_WEIGHTS = [0.65, 0.28, 0.07]

ORDER_STATUSES = ["Delivered", "Delivered", "Delivered", "Completed", "Processing"]


def generate_synthetic_transactions(
    start_date: datetime.date | None = None,
    end_date: datetime.date | None = None,
    seed: int = 42,
) -> pd.DataFrame:
    """
    Generate synthetic transactions over a specified date range.
    Defaults to 180 days leading up to today.
    """
    if end_date is None:
        end_date = datetime.date(2026, 11, 9)
    if start_date is None:
        start_date = end_date - datetime.timedelta(days=179)

    rng = np.random.default_rng(seed)
    
    total_days = (end_date - start_date).days + 1
    dates = [start_date + datetime.timedelta(days=i) for i in range(total_days)]

    records = []
    order_counter = 10001

    catalog_df = pd.DataFrame(CATALOG)
    n_products = len(catalog_df)

    for day_idx, current_date in enumerate(dates):
        # Seasonality: weekends experience ~35% volume bump
        day_of_week = current_date.weekday()
        is_weekend = day_of_week in (4, 5, 6)  # Fri, Sat, Sun
        base_orders = 38 if not is_weekend else 52
        
        # Slight upward drift to simulate realistic retail growth
        growth_factor = 1.0 + (0.15 * (day_idx / total_days))
        daily_order_count = int(rng.poisson(base_orders) * growth_factor)

        for _ in range(daily_order_count):
            order_id = f"ORD-2026-{order_counter}"
            order_counter += 1

            channel = rng.choice(CHANNELS, p=CHANNEL_WEIGHTS)
            segment = rng.choice(CUSTOMER_SEGMENTS, p=SEGMENT_WEIGHTS)
            status = rng.choice(ORDER_STATUSES)

            # Random hour within retail day (8:00 to 22:00)
            hour = int(rng.integers(8, 22))
            minute = int(rng.integers(0, 60))
            order_timestamp = datetime.datetime.combine(
                current_date, datetime.time(hour=hour, minute=minute)
            )

            # Number of line items in order
            n_items = int(rng.choice([1, 2, 3, 4], p=[0.55, 0.28, 0.12, 0.05]))
            chosen_product_indices = rng.choice(n_products, size=n_items, replace=False)

            for prod_idx in chosen_product_indices:
                prod = catalog_df.iloc[prod_idx]
                qty = int(rng.choice([1, 2, 3, 5], p=[0.70, 0.20, 0.07, 0.03]))
                discount = float(rng.choice([0.0, 0.05, 0.10, 0.15], p=[0.60, 0.20, 0.15, 0.05]))
                
                gross = round(qty * prod["base_price"], 2)
                net = round(gross * (1.0 - discount), 2)
                cogs = round(qty * prod["cost"], 2)
                profit = round(net - cogs, 2)

                records.append({
                    "order_id": order_id,
                    "timestamp": order_timestamp,
                    "date": current_date,
                    "channel": channel,
                    "customer_segment": segment,
                    "sku": prod["sku"],
                    "product_name": prod["name"],
                    "category": prod["category"],
                    "unit_price": prod["base_price"],
                    "cost_price": prod["cost"],
                    "quantity": qty,
                    "discount_rate": discount,
                    "gross_sales": gross,
                    "net_sales": net,
                    "cogs": cogs,
                    "profit": profit,
                    "status": status,
                    "is_demo": True,
                })

    df = pd.DataFrame(records)
    df["timestamp"] = pd.to_datetime(df["timestamp"])
    df["date"] = pd.to_datetime(df["date"]).dt.date
    return df
