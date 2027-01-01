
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

document.addEventListener("DOMContentLoaded", function () {

    const searchInput = document.getElementById("search");
    const categorySelect = document.getElementById("category");
    const packageSelect = document.getElementById("package");

    if (searchInput) {
        searchInput.addEventListener("input", searchResistors);
    }

    if (categorySelect) {
        categorySelect.addEventListener("change", searchResistors);
    }

    if (packageSelect) {
        packageSelect.addEventListener("change", searchResistors);
    }

    loadData();

});


// =============================================
// LOAD INVENTORY DATA FROM JAVA
// =============================================

async function loadData() {

    try {

        const response = await fetch("/api/inventory");

        if (!response.ok) {
            throw new Error("Unable to load inventory");
        }

        inventory = await response.json();

        console.log("Inventory Loaded:", inventory);

        loadDropdowns();

        showRecords(inventory);

        updateInventoryCounts(inventory);

    }

    catch (error) {

        console.error("Inventory Error:", error);

        const message = document.getElementById("message");

        if (message) {
            message.innerText = "Unable to load inventory CSV.";
        }

    }

}


// =============================================
// LOAD CATEGORY AND PACKAGE DROPDOWNS
// =============================================

function loadDropdowns() {

    const categorySelect = document.getElementById("category");
    const packageSelect = document.getElementById("package");

    if (!categorySelect || !packageSelect) {
        return;
    }

    const categories = [
        ...new Set(
            inventory
                .map(item => item.category)
                .filter(value => value && value.trim() !== "")
        )
    ];

    const packages = [
        ...new Set(
            inventory
                .map(item => item.package)
                .filter(value => value && value.trim() !== "")
        )
    ];

    categorySelect.innerHTML =
        '<option value="">All Categories</option>';

    packageSelect.innerHTML =
        '<option value="">All Packages</option>';

    categories.sort().forEach(category => {

        const option = document.createElement("option");

        option.value = category;
        option.textContent = category;

        categorySelect.appendChild(option);

    });

    packages.sort().forEach(packageName => {

        const option = document.createElement("option");

        option.value = packageName;
        option.textContent = packageName;

        packageSelect.appendChild(option);

    });

}


// =============================================
// INVENTORY SEARCH
// =============================================

function searchResistors() {

    const searchInput = document.getElementById("search");
    const categorySelect = document.getElementById("category");
    const packageSelect = document.getElementById("package");

    const searchValue = searchInput
        ? searchInput.value.trim().toLowerCase()
        : "";

    const selectedCategory = categorySelect
        ? categorySelect.value
        : "";

    const selectedPackage = packageSelect
        ? packageSelect.value
        : "";

    const filteredData = inventory.filter(item => {

        const matchesSearch =
            String(item.uniqueCode || "").toLowerCase().includes(searchValue) ||
            String(item.category || "").toLowerCase().includes(searchValue) ||
            String(item.package || "").toLowerCase().includes(searchValue) ||
            String(item.value || "").toLowerCase().includes(searchValue) ||
            String(item.location || "").toLowerCase().includes(searchValue);

        const matchesCategory =
            selectedCategory === "" ||
            item.category === selectedCategory;

        const matchesPackage =
            selectedPackage === "" ||
            item.package === selectedPackage;

        return matchesSearch && matchesCategory && matchesPackage;

    });

    showRecords(filteredData);

    updateInventoryCounts(filteredData);

}


// =============================================
// DISPLAY INVENTORY TABLE
// =============================================

function showRecords(data) {

    const recordsBody = document.getElementById("records");

    if (!recordsBody) {
        return;
    }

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
// UPDATE INVENTORY COUNTS
// =============================================

function updateInventoryCounts(data) {

    const totalElement = document.getElementById("total");
    const quantityElement = document.getElementById("quantity");
    const matchingElement = document.getElementById("matching");

    const totalQuantity = data.reduce((sum, item) => {

        return sum + (Number(item.quantityNumber) || 0);

    }, 0);

    if (totalElement) {
        totalElement.innerText = inventory.length;
    }

    if (quantityElement) {
        quantityElement.innerText = totalQuantity;
    }

    if (matchingElement) {
        matchingElement.innerText = data.length;
    }

}


// =============================================
// RESET INVENTORY SEARCH
// =============================================

function resetSearch() {

    const searchInput = document.getElementById("search");
    const categorySelect = document.getElementById("category");
    const packageSelect = document.getElementById("package");

    if (searchInput) {
        searchInput.value = "";
    }

    if (categorySelect) {
        categorySelect.value = "";
    }

    if (packageSelect) {
        packageSelect.value = "";
    }

    showRecords(inventory);

    updateInventoryCounts(inventory);

}


// =============================================
// CSV PARSER
// Supports commas, quotes and new lines
// =============================================

function parseCSV(text) {

    const rows = [];

    let row = [];
    let field = "";

    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {

        const char = text[i];

        if (char === '"') {

            if (
                inQuotes &&
                text[i + 1] === '"'
            ) {

                field += '"';
                i++;

            } else {

                inQuotes = !inQuotes;

            }

        }

        else if (char === "," && !inQuotes) {

            row.push(field);
            field = "";

        }

        else if (
            (char === "\n" || char === "\r") &&
            !inQuotes
        ) {

            row.push(field);

            if (row.some(value => value.trim() !== "")) {
                rows.push(row);
            }

            row = [];
            field = "";

            if (
                char === "\r" &&
                text[i + 1] === "\n"
            ) {
                i++;
            }

        }

        else {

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
// UPLOAD BOM FILE
// =============================================

async function uploadBOM() {

    const fileInput = document.getElementById("bomFile");

    const details = document.getElementById("componentDetails");

    if (!fileInput || !fileInput.files.length) {

        alert("Please select BOM CSV file first.");

        return;

    }

    if (inventory.length === 0) {

        alert("Inventory is not loaded yet. Please wait and try again.");

        return;

    }

    const file = fileInput.files[0];

    const reader = new FileReader();

    reader.onload = async function (event) {

        try {

            let text = event.target.result;

            // Remove UTF-8 BOM
            text = text.replace(/^\uFEFF/, "");

            const rows = parseCSV(text);

            if (rows.length < 2) {

                alert("BOM file is empty or invalid.");

                return;

            }

            // Find header row
            const headers = rows[0].map(header =>
                header.trim().replace(/^\uFEFF/, "").toLowerCase()
            );

            const referenceIndex = headers.indexOf("reference");

            if (referenceIndex === -1) {

                alert("Reference column not found in BOM CSV.");

                return;

            }

            // Read BOM references
            bomData = rows.slice(1).filter(row => {

                return row[referenceIndex] &&
                    row[referenceIndex].trim() !== "";

            });

            if (bomData.length === 0) {

                alert("No component references found in BOM.");

                return;

            }

            // Clear old results
            bomResults = [];

            currentIndex = 0;

            details.innerHTML = "Checking BOM components...";

            // Search each BOM reference in Java inventory API
            for (const row of bomData) {

                const reference = row[referenceIndex].trim();

                try {

                    const result = await checkComponent(reference);

                    bomResults.push({

                        reference: reference,

                        found: result.found,

                        records: result.records || []

                    });

                }

                catch (error) {

                    console.error(
                        "Error checking component:",
                        reference,
                        error
                    );

                    bomResults.push({

                        reference: reference,

                        found: false,

                        records: []

                    });

                }

            }

            // Display first component
            displayBOMResult();

            updateButtons();

            alert("BOM uploaded and checked successfully!");

        }

        catch (error) {

            console.error("BOM Upload Error:", error);

            details.innerText =
                "Error while reading BOM file.";

        }

    };

    reader.onerror = function () {

        alert("Unable to read BOM file.");

    };

    reader.readAsText(file);

}


// =============================================
// CHECK COMPONENT USING JAVA API
// =============================================

async function checkComponent(reference) {

    const response = await fetch(
        "/api/component?reference=" +
        encodeURIComponent(reference)
    );

    if (!response.ok) {

        throw new Error("Component API error: " + response.status);

    }

    return await response.json();

}


// =============================================
// DISPLAY BOM COMPONENT DETAILS
// =============================================

function displayBOMResult() {

    const details = document.getElementById("componentDetails");

    if (!details) {
        return;
    }

    if (bomResults.length === 0) {

        details.innerHTML = "No BOM components available.";

        return;

    }

    if (
        currentIndex < 0 ||
        currentIndex >= bomResults.length
    ) {
        return;
    }

    const component = bomResults[currentIndex];

    let html = `
        <div class="bom-result">

            <h3>
                Component ${currentIndex + 1} of ${bomResults.length}
            </h3>

            <h4>
                Reference: ${escapeHTML(component.reference)}
            </h4>
    `;

    // If component is not found
    if (!component.found || component.records.length === 0) {

        html += `
            <div class="not-found">
                <h2>FILE NOT FOUND</h2>
                <p>
                    Component ${escapeHTML(component.reference)}
                    is not available in Inventory CSV.
                </p>
            </div>
        `;

    }

    // If component is found
    else {

        html += `
            <h3>Component Found</h3>

            <table border="1" cellpadding="8" cellspacing="0">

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

        component.records.forEach(item => {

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
                                 rel="noopener noreferrer">Open Datasheet</a>`
                            : "-"
                        }
                    </td>

                </tr>
            `;

        });

        html += `
                </tbody>

            </table>
        `;

    }

    html += `</div>`;

    details.innerHTML = html;

}


// =============================================
// HTML ESCAPE
// =============================================

function escapeHTML(value) {

    return String(value ?? "").replace(/[&<>"']/g, function (char) {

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

    if (!nextBtn || !previousBtn) {
        return;
    }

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

    if (fileInput) {
        fileInput.value = "";
    }

    if (details) {
        details.innerHTML = "";
    }

    updateButtons();

}


// =============================================
// OHMS VALUE CONVERSION
// =============================================

function parseOhms(value) {

    if (!value) {
        return 0;
    }

    let text = String(value)
        .trim()
        .toUpperCase()
        .replace(/Ω/g, "")
        .replace(/\s/g, "");

    let multiplier = 1;

    if (text.endsWith("K")) {

        multiplier = 1000;
        text = text.slice(0, -1);

    }

    else if (text.endsWith("M")) {

        multiplier = 1000000;
        text = text.slice(0, -1);

    }

    const numberValue = parseFloat(text);

    return isNaN(numberValue)
        ? 0
        : numberValue * multiplier;

}
