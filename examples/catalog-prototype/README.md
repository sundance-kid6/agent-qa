# Synthetic demonstration inputs

These products and specifications are invented fixtures, not manufacturer facts.

1. Upload `catalog.csv` as the Shopify-shaped product export.
2. Upload `source-map.csv` as the separate mapping file.
3. Upload **both** `specifications.pdf` and `specifications.html` as sources.

Expected: 12 field checks, five supported suggestions, seven unresolved. The two refrigerator variants have different voltages and phases. The gas range supplies BTU only. The unknown product has no source-backed facts.

`specifications.txt` is an alternative text-format example. To use it instead of the PDF, change the corresponding Source File cells in a copy of the mapping CSV. Do not change the original source facts to make a test pass.

Review output is not a Shopify import file. No store data is changed.
