import os

script_content = '''# Build script for RetailIQ Dashboard with Global Currency System
import re

source_path = "website/app/dashboard/page.tsx"
with open(source_path, "r", encoding="utf-8") as f:
    text = f.read()

print("Original length:", len(text))
'''

with open("scratch/test_replace.py", "w", encoding="utf-8") as f:
    f.write(script_content)
print("Saved scratch/test_replace.py")

