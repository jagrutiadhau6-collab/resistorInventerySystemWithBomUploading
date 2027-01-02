
// =============================================
// GLOBAL VARIABLES
// =============================================

let inventory = [];
let bomData = [];
let bomResults = [];
let currentIndex = 0;
let bomPackageCurrentIndex = -1;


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

    // CREATE STOCK MANAGEMENT PANEL
    setupStockManagementUI();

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

        // STOCK MANAGEMENT UPDATE
        populateStockComponentSelect();
        renderStockAlerts();

        // Refresh BOM records with latest stock quantities
        bomResults.forEach(component => {

            component.records = component.records.map(oldItem => {

                const updatedItem = inventory.find(item =>
                    item.uniqueCode === oldItem.uniqueCode
                );

                return updatedItem || oldItem;
            });
        });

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
    // Packages will be loaded according to matched BOM value.
    if (bomPackageSelect) {

        bomPackageSelect.innerHTML =
            '<option value="">All Matching Packages</option>';
    }
}


// =============================================
// OHMS PARSING
// =============================================

function parseOhms(value) {

    if (value === null || value === undefined) return 0;

    let text = String(value).toUpperCase().trim();

    text = text.replace(/[,;]\s*\d+(?:\.\d+)?[%&]?$/, "");
    text = text.replace(/(?:±|\+\/-)\s*\d+(?:\.\d+)?%?/g, "");
    text = text.replace(/\s*\d+(?:\.\d+)?%$/, "");

    text = text
        .replace(/OHMS?/g, "")
        .replace(/Ω/g, "")
        .replace(/\s/g, "");

    text = text.replace(/E/g, "R");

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
        bomPackageCurrentIndex = -1;

        if (details) {
            details.innerHTML = "Checking BOM components...";
        }

        // MATCH USING VALUE ONLY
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
// UPDATE BOM PACKAGE DROPDOWN
// =============================================

function updateBOMPackageDropdown(component) {

    const bomPackageSelect =
        document.getElementById("bomPackage");

    if (!bomPackageSelect) return;

    // GET ONLY PACKAGES FROM MATCHED RECORDS
    const packages = [
        ...new Set(
            component.records
                .map(item => String(item.package || "").trim())
                .filter(Boolean)
        )
    ].sort((a, b) =>
        a.localeCompare(b, undefined, {
            numeric: true,
            sensitivity: "base"
        })
    );

    // CHECK IF CURRENT COMPONENT CHANGED
    const componentChanged =
        bomPackageCurrentIndex !== currentIndex;

    // RESET PACKAGE WHEN MOVING TO ANOTHER COMPONENT
    if (componentChanged) {

        bomPackageCurrentIndex = currentIndex;

        bomPackageSelect.innerHTML =
            '<option value="">All Matching Packages</option>';
    }

    const previousSelection = componentChanged
        ? ""
        : bomPackageSelect.value;

    bomPackageSelect.innerHTML =
        '<option value="">All Matching Packages</option>';

    // ADD MATCHED PACKAGES ONLY
    packages.forEach(packageName => {

        const option = document.createElement("option");

        option.value = packageName;
        option.textContent = packageName;

        bomPackageSelect.appendChild(option);
    });

    // KEEP SELECTION IF STILL AVAILABLE
    if (packages.includes(previousSelection)) {
        bomPackageSelect.value = previousSelection;
    } else {
        bomPackageSelect.value = "";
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

    // UPDATE PACKAGE DROPDOWN FOR CURRENT BOM COMPONENT
    updateBOMPackageDropdown(component);

    const selectedPackage =
        document.getElementById("bomPackage")?.value || "";

    // FILTER MATCHED RECORDS BY SELECTED PACKAGE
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
                    : "All Matching Packages"}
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
    bomPackageCurrentIndex = -1;

    const fileInput = document.getElementById("bomFile");
    const details = document.getElementById("componentDetails");

    if (fileInput) fileInput.value = "";

    if (details) details.innerHTML = "";

    const bomPackage = document.getElementById("bomPackage");

    if (bomPackage) {
        bomPackage.innerHTML =
            '<option value="">All Matching Packages</option>';
        bomPackage.value = "";
    }

    updateButtons();
}


// ==================================================
// STOCK MANAGEMENT SYSTEM - NEW CODE
// ==================================================


// =============================================
// CREATE STOCK MANAGEMENT UI
// =============================================

function setupStockManagementUI() {

    if (document.getElementById("stockManagementPanel")) {
        return;
    }

    const panel = document.createElement("div");

    panel.id = "stockManagementPanel";

    panel.innerHTML = `

        <style>

            #stockManagementPanel {
                margin: 25px 0;
                padding: 20px;
                border: 1px solid #ccc;
                border-radius: 10px;
                background: #f8f9fa;
            }

            #stockManagementPanel h2 {
                margin-top: 0;
            }

            .stock-form {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
                gap: 12px;
                align-items: end;
            }

            .stock-form label {
                display: block;
                font-weight: bold;
                margin-bottom: 6px;
            }

            .stock-form input,
            .stock-form select {
                width: 100%;
                box-sizing: border-box;
                padding: 10px;
                border: 1px solid #bbb;
                border-radius: 5px;
            }

            #useStockButton {
                padding: 11px 16px;
                border: none;
                border-radius: 5px;
                background: #1769aa;
                color: white;
                cursor: pointer;
                font-weight: bold;
            }

            #useStockButton:disabled {
                background: #888;
                cursor: not-allowed;
            }

            #stockMessage {
                margin-top: 15px;
                font-weight: bold;
            }

            .stock-alert {
                margin: 8px 0;
                padding: 12px;
                border-radius: 5px;
            }

            .stock-normal {
                background: #e8f5e9;
                border-left: 5px solid #2e7d32;
            }

            .stock-low {
                background: #fff3cd;
                border-left: 5px solid #d39e00;
            }

            .stock-critical {
                background: #fce4d6;
                border-left: 5px solid #e65100;
            }

            .stock-out {
                background: #f8d7da;
                border-left: 5px solid #c62828;
            }

            #stockAlertList {
                margin-top: 15px;
            }

            @media(max-width: 600px) {
                .stock-form {
                    grid-template-columns: 1fr;
                }
            }

        </style>

        <h2>Resistor Stock Management</h2>

        <p>
            Select a resistor, enter project name and quantity used.
            Stock will be updated automatically.
        </p>

        <form id="stockUsageForm">

            <div class="stock-form">

                <div>
                    <label for="stockComponent">
                        Select Resistor
                    </label>

                    <select id="stockComponent" required>
                        <option value="">Select Resistor</option>
                    </select>
                </div>

                <div>
                    <label for="stockProject">
                        Project / Work Name
                    </label>

                    <input
                        type="text"
                        id="stockProject"
                        placeholder="Enter project name"
                        required
                    >
                </div>

                <div>
                    <label for="stockUsedQuantity">
                        Quantity Used
                    </label>

                    <input
                        type="number"
                        id="stockUsedQuantity"
                        min="1"
                        step="1"
                        placeholder="Enter quantity"
                        required
                    >
                </div>

                <div>
                    <button type="submit" id="useStockButton">
                        Use Stock
                    </button>
                </div>

            </div>

        </form>

        <div id="stockMessage"></div>

        <h3>Stock Alerts</h3>

        <div id="stockAlertList">
            Loading stock information...
        </div>

    `;

    const message = document.getElementById("message");
    const records = document.getElementById("records");

    if (message) {

        message.insertAdjacentElement("afterend", panel);

    } else if (records && records.closest("table")) {

        records.closest("table").insertAdjacentElement(
            "beforebegin",
            panel
        );

    } else {

        document.body.prepend(panel);
    }

    document.getElementById("stockUsageForm")
        ?.addEventListener("submit", submitStockUsage);
}


// =============================================
// POPULATE RESISTOR SELECT
// =============================================

function populateStockComponentSelect() {

    const select = document.getElementById("stockComponent");

    if (!select) return;

    const previousValue = select.value;

    select.innerHTML =
        '<option value="">Select Resistor</option>';

    inventory.forEach(item => {

        const option = document.createElement("option");

        option.value = item.uniqueCode;

        option.textContent =
            item.uniqueCode +
            " | " +
            item.value +
            " | " +
            item.package +
            " | Available: " +
            item.quantityNumber;

        option.disabled = Number(item.quantityNumber) <= 0;

        select.appendChild(option);
    });

    if (
        previousValue &&
        inventory.some(item => item.uniqueCode === previousValue)
    ) {
        select.value = previousValue;
    }
}


// =============================================
// SUBMIT STOCK USAGE
// =============================================

async function submitStockUsage(event) {

    event.preventDefault();

    const select = document.getElementById("stockComponent");
    const projectInput = document.getElementById("stockProject");
    const quantityInput = document.getElementById("stockUsedQuantity");

    const message = document.getElementById("stockMessage");
    const button = document.getElementById("useStockButton");

    const uniqueCode = select.value;
    const projectName = projectInput.value.trim();
    const usedQuantity = Number(quantityInput.value);

    if (!uniqueCode) {
        message.innerText = "Please select a resistor.";
        return;
    }

    if (!projectName) {
        message.innerText = "Please enter project name.";
        return;
    }

    if (
        !Number.isInteger(usedQuantity) ||
        usedQuantity <= 0
    ) {
        message.innerText = "Please enter a valid quantity.";
        return;
    }

    const selectedItem = inventory.find(item =>
        item.uniqueCode === uniqueCode
    );

    if (!selectedItem) {
        message.innerText = "Selected resistor not found.";
        return;
    }

    if (usedQuantity > Number(selectedItem.quantityNumber)) {
        message.innerText =
            "Insufficient stock. Available quantity: " +
            selectedItem.quantityNumber;

        return;
    }

    button.disabled = true;
    button.innerText = "Updating...";

    message.innerText = "Updating stock...";

    try {

        const formData = new URLSearchParams();

        formData.append("uniqueCode", uniqueCode);
        formData.append("projectName", projectName);
        formData.append("usedQuantity", usedQuantity);

        const response = await fetch("/api/use-stock", {

            method: "POST",

            headers: {
                "Content-Type":
                    "application/x-www-form-urlencoded"
            },

            body: formData.toString()

        });

        const result = await response.json();

        if (!response.ok || !result.success) {

            throw new Error(
                result.message || "Unable to update stock."
            );
        }

        message.innerText =
            "Stock updated successfully! Remaining stock: " +
            result.remainingQuantity +
            ". " +
            result.emailMessage;

        message.style.color = "#176b2c";

        quantityInput.value = "";

        // Reload inventory with updated stock
        await loadData();

        // Keep selected resistor selected
        select.value = uniqueCode;

        // Refresh BOM result if already uploaded
        if (bomResults.length > 0) {
            displayBOMResult();
        }

    } catch (error) {

        console.error("Stock Update Error:", error);

        message.innerText = error.message;
        message.style.color = "#c62828";

    } finally {

        button.disabled = false;
        button.innerText = "Use Stock";
    }
}


// =============================================
// DISPLAY STOCK ALERTS
// =============================================

function renderStockAlerts() {

    const alertList = document.getElementById("stockAlertList");

    if (!alertList) return;

    if (inventory.length === 0) {

        alertList.innerHTML = "No inventory records available.";
        return;
    }

    const alertItems = inventory.filter(item =>
        item.stockStatus &&
        item.stockStatus !== "NORMAL"
    );

    if (alertItems.length === 0) {

        alertList.innerHTML = `
            <div class="stock-alert stock-normal">
                All resistor stocks are at normal levels.
            </div>
        `;

        return;
    }

    let html = "";

    alertItems.forEach(item => {

        let cssClass = "stock-normal";
        let statusText = "NORMAL";

        if (item.stockStatus === "LOW") {

            cssClass = "stock-low";
            statusText = "LOW STOCK";

        } else if (item.stockStatus === "CRITICAL") {

            cssClass = "stock-critical";
            statusText = "CRITICAL STOCK";

        } else if (item.stockStatus === "OUT_OF_STOCK") {

            cssClass = "stock-out";
            statusText = "OUT OF STOCK";
        }

        html += `

            <div class="stock-alert ${cssClass}">

                <strong>${statusText}</strong>

                <br>

                Unique Code:
                ${escapeHTML(item.uniqueCode)}

                <br>

                Value:
                ${escapeHTML(item.value)}

                <br>

                Package:
                ${escapeHTML(item.package)}

                <br>

                Initial Stock:
                ${Number(item.initialQuantity) || 0}

                <br>

                Remaining Stock:
                ${Number(item.quantityNumber) || 0}

                <br>

                Stock Reduction:
                ${Number(item.stockReductionPercent || 0).toFixed(2)}%

            </div>

        `;
    });

    alertList.innerHTML = html;
}
