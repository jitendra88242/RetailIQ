import requests
import json
import uuid

SUPABASE_URL = "http://127.0.0.1:54321"
ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"
SERVICE_ROLE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU"

email = "po_demo_owner@test.com"
password = "Password123!"

admin_headers = {
    "apikey": SERVICE_ROLE_KEY,
    "Authorization": f"Bearer {SERVICE_ROLE_KEY}",
    "Content-Type": "application/json",
}

# 1. Check or create user
u_res = requests.post(f"{SUPABASE_URL}/auth/v1/admin/users", headers=admin_headers, json={
    "email": email,
    "password": password,
    "email_confirm": True,
    "user_metadata": {"full_name": "Demo Business Owner"},
})
if u_res.status_code in [200, 201]:
    user = u_res.json()
else:
    list_res = requests.get(f"{SUPABASE_URL}/auth/v1/admin/users", headers=admin_headers)
    user = next((u for u in list_res.json().get("users", []) if u.get("email") == email), None)

# Update password to ensure it matches
requests.put(f"{SUPABASE_URL}/auth/v1/admin/users/{user['id']}", headers=admin_headers, json={
    "password": password
})

# 2. Login to get token
login_res = requests.post(f"{SUPABASE_URL}/auth/v1/token?grant_type=password", headers={
    "apikey": ANON_KEY,
    "Content-Type": "application/json"
}, json={"email": email, "password": password})
token = login_res.json()["access_token"]

# 3. Check if user already has a business
user_headers = {
    "apikey": ANON_KEY,
    "Authorization": f"Bearer {token}",
    "Content-Type": "application/json",
    "Prefer": "return=representation",
}
bm_res = requests.get(f"{SUPABASE_URL}/rest/v1/business_members?user_id=eq.{user['id']}", headers=user_headers)
bms = bm_res.json()

if not bms:
    # Create business
    biz_res = requests.post(f"{SUPABASE_URL}/rest/v1/rpc/create_business", headers=user_headers, json={
        "p_name": "Apex Flagship Store",
        "p_slug": "apex-flagship-store",
        "p_default_currency": "INR",
    })
    biz_id = biz_res.json()
else:
    biz_id = bms[0]["business_id"]

# 4. Check existing products
p_res = requests.get(f"{SUPABASE_URL}/rest/v1/products?business_id=eq.{biz_id}", headers=user_headers)
prods = p_res.json()

if len(prods) < 3:
    demo_prods = [
        {"sku": "APX-OVT-01", "name": "Cashmere Wool Overcoat", "category": "Apparel", "base_price_inr": 6500.0, "cost_inr": 2500.0, "current_stock": 12, "reorder_level": 25, "lead_time_days": 7, "velocity_14d": 20, "safety_stock": 10},
        {"sku": "APX-HDP-02", "name": "Wireless ANC Headphones", "category": "Electronics", "base_price_inr": 8900.0, "cost_inr": 3200.0, "current_stock": 8, "reorder_level": 20, "lead_time_days": 10, "velocity_14d": 15, "safety_stock": 8},
        {"sku": "APX-KTL-03", "name": "Ceramic Drip Kettle", "category": "Home & Kitchen", "base_price_inr": 2100.0, "cost_inr": 850.0, "current_stock": 5, "reorder_level": 15, "lead_time_days": 5, "velocity_14d": 12, "safety_stock": 6},
    ]
    for dp in demo_prods:
        c_inr = dp.pop("cost_inr")
        dp["business_id"] = biz_id
        ins_p = requests.post(f"{SUPABASE_URL}/rest/v1/products", headers=user_headers, json=dp).json()[0]
        requests.post(f"{SUPABASE_URL}/rest/v1/product_costs", headers=user_headers, json={
            "business_id": biz_id,
            "product_id": ins_p["id"],
            "cost_inr": c_inr,
        })

print(f"SETUP_SUCCESS: email={email} password={password} biz_id={biz_id}")
