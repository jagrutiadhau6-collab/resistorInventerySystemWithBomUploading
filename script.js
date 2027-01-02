
// =============================================
// GLOBAL VARIABLES
// =============================================

let inventory = [];
let bomData = [];
let bomResults = [];
let currentIndex = 0;


// =============================================
// START APPLICATION
// =============================================

document.addEventListener("DOMContentLoaded", () => {

    document.getElementById("search")
        ?.addEventListener("input", searchResistors);

    document.getElementById("category")
        ?.addEventListener("change", searchResistors);

    document.getElementById("package")
        ?.addEventListener("change", searchResistors);

    // BOM PACKAGE DROPDOWN EVENT
    document.getElementById("bomPackage")
        ?.addEventListener("change", displayBOMResult);

    loadData();

    updateButtons();
});


// =============================================
// LOAD INVENTORY
// =============================================

async function loadData() {

    const message = document.getElementById("message");

    try {

        const response = await fetch("/api/inventory");

        if (!response.ok) {
            throw new Error("Inventory API error");
        }

        inventory = await response.json();

        console.log("Inventory Loaded:", inventory);

        loadDropdowns();
        showRecords(inventory);
        updateInventoryCounts(inventory);

        if (message) {
            message.innerText =
                "Inventory loaded successfully. Total records: " +
                inventory.length;
        }

    } catch (error) {

        console.error(error);

        if (message) {
            message.innerText = "Unable to load Inventory CSV.";
        }
    }
}


// =============================================
// LOAD DROPDOWNS
// =============================================

function loadDropdowns() {

    const categorySelect = document.getElementById("category");
    const packageSelect = document.getElementById("package");
    const bomPackageSelect = document.getElementById("bomPackage");

    // Get unique categories and packages from Inventory CSV
    const categories = [
        ...new Set(
            inventory
                .map(item => String(item.category || "").trim())
                .filter(Boolean)
        )
    ].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: "base" })
    );

    const packages = [
        ...new Set(
            inventory
                .map(item => String(item.package || "").trim())
                .filter(Boolean)
        )
    ].sort((a, b) =>
        a.localeCompare(b, undefined, {
            numeric: true,
            sensitivity: "base"
        })
    );

    // CATEGORY DROPDOWN
    if (categorySelect) {

        categorySelect.innerHTML =
            '<option value="">All Categories</option>';

        categories.forEach(value => {

            const option = document.createElement("option");

            option.value = value;
            option.textContent = value;

            categorySelect.appendChild(option);
        });
    }

    // INVENTORY PACKAGE DROPDOWN
    if (packageSelect) {

        packageSelect.innerHTML =
            '<option value="">All Packages</option>';

        packages.forEach(value => {

            const option = document.createElement("option");

            option.value = value;
            option.textContent = value;

            packageSelect.appendChild(option);
        });
    }

    // BOM PACKAGE DROPDOWN
    if (bomPackageSelect) {

        bomPackageSelect.innerHTML =
            '<option value="">All Packages</option>';

        packages.forEach(value => {

            const option = document.createElement("option");

            option.value = value;
            option.textContent = value;

            bomPackageSelect.appendChild(option);
        });
    }
}


// =============================================
// OHMS PARSING
// =============================================

function parseOhms(value) {

    if (value === null || value === undefined) return 0;

    let text = String(value).toUpperCase().trim();

    // Remove tolerance suffix
    text = text.replace(/[,;]\s*\d+(?:\.\d+)?[%&]?$/, "");
    text = text.replace(/(?:±|\+\/-)\s*\d+(?:\.\d+)?%?/g, "");
    text = text.replace(/\s*\d+(?:\.\d+)?%$/, "");

    // Remove units
    text = text
        .replace(/OHMS?/g, "")
        .replace(/Ω/g, "")
        .replace(/\s/g, "");

    // E represents ohms in some inventory formats
    text = text.replace(/E/g, "R");

    // Handle 4K7, 4R7, 1M5
    const specialMatch = text.match(/^(\d+)([RKM])(\d+)$/);

    if (specialMatch) {

        const first = Number(specialMatch[1]);
        const last = Number(specialMatch[3]);

        const multiplier = {
            R: 1,
            K: 1000,
            M: 1000000
        }[specialMatch[2]];

        return (
            first + last / Math.pow(10, specialMatch[3].length)
        ) * multiplier;
    }

    // Handle 470, 470R, 4.7K, 1M
    const normalMatch = text.match(/^(\d+(?:\.\d+)?)([RKM]?)$/);

    if (normalMatch) {

        const number = Number(normalMatch[1]);

        const multiplier = {
            "": 1,
            R: 1,
            K: 1000,
            M: 1000000
        }[normalMatch[2]];

        return number * multiplier;
    }

    return 0;
}


// =============================================
// INVENTORY SEARCH
// =============================================

function searchResistors() {

    const searchValue = document.getElementById("search")
        ?.value.trim().toLowerCase() || "";

    const selectedCategory =
        document.getElementById("category")?.value || "";

    const selectedPackage =
        document.getElementById("package")?.value || "";

    const searchedOhms = parseOhms(searchValue);

    const filteredData = inventory.filter(item => {

        const uniqueCode = String(item.uniqueCode || "").toLowerCase();
        const category = String(item.category || "").toLowerCase();
        const packageName = String(item.package || "").toLowerCase();
        const value = String(item.value || "").toLowerCase();
        const location = String(item.location || "").toLowerCase();

        let matchesSearch =
            searchValue === "" ||
            uniqueCode.includes(searchValue) ||
            category.includes(searchValue) ||
            packageName.includes(searchValue) ||
            value.includes(searchValue) ||
            location.includes(searchValue);

        // Numeric Ohms comparison
        if (searchedOhms > 0) {

            const inventoryOhms = parseOhms(item.value);

            if (
                inventoryOhms > 0 &&
                Math.abs(inventoryOhms - searchedOhms) < 0.0001
            ) {
                matchesSearch = true;
            }
        }

        const matchesCategory =
            !selectedCategory ||
            item.category === selectedCategory;

        const matchesPackage =
            !selectedPackage ||
            item.package === selectedPackage;

        return matchesSearch && matchesCategory && matchesPackage;

    });

    showRecords(filteredData);
    updateInventoryCounts(filteredData);
}


// =============================================
// DISPLAY INVENTORY
// =============================================

function showRecords(data) {

    const recordsBody = document.getElementById("records");

    if (!recordsBody) return;

    recordsBody.innerHTML = "";

    if (data.length === 0) {

        recordsBody.innerHTML = `
            <tr>
                <td colspan="7">No Components Found</td>
            </tr>
        `;

        return;
    }

    data.forEach(item => {

        const row = document.createElement("tr");

        const values = [
            item.uniqueCode,
            item.category,
            item.package,
            item.value,
            item.location,
            item.quantity,
            item.datasheetUrl
        ];

        values.forEach((value, index) => {

            const cell = document.createElement("td");

            if (index === 6 && value) {

                const link = document.createElement("a");

                link.href = value;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = "Datasheet";

                cell.appendChild(link);

            } else {
                cell.textContent = value || "-";
            }

            row.appendChild(cell);

        });

        recordsBody.appendChild(row);

    });
}


// =============================================
// INVENTORY COUNTS
// =============================================

function updateInventoryCounts(data) {

    const total = document.getElementById("total");
    const quantity = document.getElementById("quantity");
    const matching = document.getElementById("matching");

    const totalQuantity = data.reduce(
        (sum, item) => sum + (Number(item.quantityNumber) || 0),
        0
    );

    if (total) total.innerText = inventory.length;
    if (quantity) quantity.innerText = totalQuantity;
    if (matching) matching.innerText = data.length;
}


// =============================================
// RESET INVENTORY SEARCH
// =============================================

function resetSearch() {

    document.getElementById("search").value = "";
    document.getElementById("category").value = "";
    document.getElementById("package").value = "";

    showRecords(inventory);
    updateInventoryCounts(inventory);
}


// =============================================
// CSV PARSER
// =============================================

function parseCSV(text) {

    const rows = [];

    let row = [];
    let field = "";
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {

        const char = text[i];

        if (char === '"') {

            if (inQuotes && text[i + 1] === '"') {
                field += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }

        } else if (char === "," && !inQuotes) {

            row.push(field);
            field = "";

        } else if (
            (char === "\n" || char === "\r") &&
            !inQuotes
        ) {

            row.push(field);

            if (row.some(value => value.trim() !== "")) {
                rows.push(row);
            }

            row = [];
            field = "";

            if (char === "\r" && text[i + 1] === "\n") {
                i++;
            }

        } else {

            field += char;
        }
    }

    if (field.length > 0 || row.length > 0) {

        row.push(field);

        if (row.some(value => value.trim() !== "")) {
            rows.push(row);
        }
    }

    return rows;
}


// =============================================
// NORMALIZE HEADER
// =============================================

function normalizeHeader(value) {

    return String(value || "")
        .replace(/^\uFEFF/, "")
        .trim()
        .toLowerCase();
}


// =============================================
// UPLOAD BOM
// =============================================

async function uploadBOM() {

    const fileInput = document.getElementById("bomFile");
    const details = document.getElementById("componentDetails");

    if (!fileInput || !fileInput.files.length) {
        alert("Please select BOM CSV file first.");
        return;
    }

    if (inventory.length === 0) {
        alert("Inventory is not loaded yet.");
        return;
    }

    const file = fileInput.files[0];

    if (!file.name.toLowerCase().endsWith(".csv")) {
        alert("Please upload a CSV file.");
        return;
    }

    try {

        let text = await file.text();

        text = text.replace(/^\uFEFF/, "");

        const rows = parseCSV(text);

        if (rows.length < 2) {
            alert("BOM CSV is empty or invalid.");
            return;
        }

        // Find Reference and Value columns
        const headerIndex = rows.findIndex(row => {

            const headers = row.map(normalizeHeader);

            return headers.includes("reference") &&
                   headers.includes("value");

        });

        if (headerIndex === -1) {

            alert(
                "BOM CSV must contain both Reference and Value columns."
            );

            return;
        }

        const headers = rows[headerIndex].map(normalizeHeader);

        const referenceIndex = headers.indexOf("reference");
        const valueIndex = headers.indexOf("value");

        // Read BOM components
        bomData = rows.slice(headerIndex + 1)
            .filter(row =>
                row[referenceIndex]?.trim() &&
                row[valueIndex]?.trim()
            )
            .map(row => ({
                reference: row[referenceIndex].trim(),
                value: row[valueIndex].trim()
            }));

        if (bomData.length === 0) {

            alert("No valid BOM components found.");
            return;
        }

        bomResults = [];
        currentIndex = 0;

        if (details) {
            details.innerHTML = "Checking BOM components...";
        }

        // Match using VALUE only
        for (const component of bomData) {

            const bomOhms = parseOhms(component.value);

            let matchedRecords = [];

            if (bomOhms > 0) {

                matchedRecords = inventory.filter(item => {

                    const inventoryOhms = parseOhms(item.value);

                    return inventoryOhms > 0 &&
                        Math.abs(inventoryOhms - bomOhms) < 0.0001;

                });
            }

            bomResults.push({

                reference: component.reference,
                value: component.value,
                found: matchedRecords.length > 0,
                records: matchedRecords

            });
        }

        displayBOMResult();
        updateButtons();

        const foundCount =
            bomResults.filter(item => item.found).length;

        alert(
            "BOM uploaded successfully!\n\n" +
            "Total: " + bomResults.length +
            "\nFound: " + foundCount +
            "\nNot Found: " + (bomResults.length - foundCount)
        );

    } catch (error) {

        console.error("BOM Upload Error:", error);

        if (details) {
            details.innerText = "Error while reading BOM file.";
        }

        alert("Error while reading BOM file.");
    }
}


// =============================================
// DISPLAY BOM RESULT
// =============================================

function displayBOMResult() {

    const details = document.getElementById("componentDetails");

    if (!details) return;

    if (bomResults.length === 0) {
        details.innerHTML = "No BOM components available.";
        return;
    }

    const component = bomResults[currentIndex];

    // Filter this BOM value's inventory matches by selected package
    const selectedPackage =
        document.getElementById("bomPackage")?.value || "";

    const filteredRecords = selectedPackage
        ? component.records.filter(item =>
            String(item.package || "").trim().toLowerCase() ===
            selectedPackage.trim().toLowerCase()
        )
        : component.records;

    let html = `

        <div class="bom-result">

            <h3>
                Component ${currentIndex + 1} of ${bomResults.length}
            </h3>

            <h4>
                Reference: ${escapeHTML(component.reference)}
            </h4>

            <h4>
                BOM Value: ${escapeHTML(component.value)}
            </h4>

            <h4>
                Selected Package: ${selectedPackage
                    ? escapeHTML(selectedPackage)
                    : "All Packages"}
            </h4>

    `;

    if (filteredRecords.length === 0) {

        html += `

            <div class="not-found">

                <h2>${component.records.length > 0
                    ? "PACKAGE NOT FOUND"
                    : "FILE NOT FOUND"}</h2>

                <p>
                    ${
                        component.records.length > 0
                        ? "No inventory record for this BOM value was found in the selected package."
                        : "Value " + escapeHTML(component.value) +
                          " is not available in Inventory CSV."
                    }
                </p>

            </div>

        `;

    } else {

        html += `

            <h3>Component Found</h3>

            <div class="table-container">

                <table>

                    <thead>
                        <tr>
                            <th>Unique Code</th>
                            <th>Category</th>
                            <th>Package</th>
                            <th>Value</th>
                            <th>Location</th>
                            <th>Quantity</th>
                            <th>Datasheet</th>
                        </tr>
                    </thead>

                    <tbody>

        `;

        filteredRecords.forEach(item => {

            html += `

                <tr>

                    <td>${escapeHTML(item.uniqueCode)}</td>
                    <td>${escapeHTML(item.category)}</td>
                    <td>${escapeHTML(item.package)}</td>
                    <td>${escapeHTML(item.value)}</td>
                    <td>${escapeHTML(item.location)}</td>
                    <td>${escapeHTML(item.quantity)}</td>

                    <td>
                        ${
                            item.datasheetUrl
                            ? `<a href="${escapeHTML(item.datasheetUrl)}"
                                 target="_blank"
                                 rel="noopener noreferrer">
                                 Open Datasheet
                               </a>`
                            : "-"
                        }
                    </td>

                </tr>

            `;

        });

        html += `

                    </tbody>

                </table>

            </div>

        `;
    }

    html += `</div>`;

    details.innerHTML = html;
}


// =============================================
// HTML ESCAPE
// =============================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, char => {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[char];
    });
}


// =============================================
// NEXT COMPONENT
// =============================================

function nextButton() {

    if (currentIndex < bomResults.length - 1) {

        currentIndex++;

        displayBOMResult();
        updateButtons();
    }
}


// =============================================
// PREVIOUS COMPONENT
// =============================================

function previousButton() {

    if (currentIndex > 0) {

        currentIndex--;

        displayBOMResult();
        updateButtons();
    }
}


// =============================================
// ENABLE / DISABLE BUTTONS
// =============================================

function updateButtons() {

    const nextBtn = document.getElementById("nextBtn");
    const previousBtn = document.getElementById("previousBtn");

    if (!nextBtn || !previousBtn) return;

    nextBtn.disabled =
        bomResults.length === 0 ||
        currentIndex >= bomResults.length - 1;

    previousBtn.disabled =
        bomResults.length === 0 ||
        currentIndex <= 0;
}


// =============================================
// RESET BOM
// =============================================

function resetBOM() {

    bomData = [];
    bomResults = [];
    currentIndex = 0;

    const fileInput = document.getElementById("bomFile");
    const details = document.getElementById("componentDetails");

    if (fileInput) fileInput.value = "";

    if (details) details.innerHTML = "";

    // Reset BOM package dropdown
    const bomPackage = document.getElementById("bomPackage");

    if (bomPackage) {
        bomPackage.value = "";
    }

    updateButtons();
}