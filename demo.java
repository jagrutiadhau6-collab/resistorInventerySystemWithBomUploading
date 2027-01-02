import com.sun.net.httpserver.*;
import javax.net.ssl.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public class demo {

    static String CSV_FILE = "Electronics Lab Inventory - Resistor.csv";
    static String STOCK_FILE = "stock-state.properties";
    static String USAGE_FILE = "stock-usage.csv";

    static Properties stockState = new Properties();

    public static void main(String[] args) throws Exception {

        loadStockState();

        HttpServer server = HttpServer.create(
            new InetSocketAddress("127.0.0.1", 0), 0
        );

        server.createContext("/", exchange ->
            sendFile(exchange, "index.html", "text/html")
        );

        server.createContext("/script.js", exchange ->
            sendFile(exchange, "script.js", "application/javascript")
        );

        // =====================================
        // INVENTORY API
        // =====================================

        server.createContext("/api/inventory", exchange -> {

            try {

                List<Map<String, String>> records = readCSV();

                synchronized (stockState) {
                    initializeStock(records);
                }

                StringBuilder json = new StringBuilder("[");

                for (int i = 0; i < records.size(); i++) {

                    Map<String, String> record = records.get(i);

                    if (i > 0) {
                        json.append(",");
                    }

                    String uniqueCode = getValue(record, "unique code");
                    String category = getValue(record, "category");
                    String packageName = getValue(record, "package");
                    String value = getValue(record, "value");
                    String location = getValue(record, "location");
                    String datasheet = getValue(record, "datasheet url");

                    String key = stockKey(uniqueCode);

                    int initialQuantity = getStockNumber(key, "initial");
                    int currentQuantity = getStockNumber(key, "current");

                    double reduction = initialQuantity > 0
                        ? ((initialQuantity - currentQuantity) * 100.0)
                            / initialQuantity
                        : 0;

                    String status = getStockStatus(
                        initialQuantity,
                        currentQuantity
                    );

                    json.append("{")
                        .append("\"uniqueCode\":").append(jsonText(uniqueCode)).append(",")
                        .append("\"category\":").append(jsonText(category)).append(",")
                        .append("\"package\":").append(jsonText(packageName)).append(",")
                        .append("\"value\":").append(jsonText(value)).append(",")
                        .append("\"location\":").append(jsonText(location)).append(",")
                        .append("\"quantity\":").append(jsonText(String.valueOf(currentQuantity))).append(",")
                        .append("\"quantityNumber\":").append(currentQuantity).append(",")
                        .append("\"initialQuantity\":").append(initialQuantity).append(",")
                        .append("\"stockReductionPercent\":").append(reduction).append(",")
                        .append("\"stockStatus\":").append(jsonText(status)).append(",")
                        .append("\"ohmsValue\":").append(parseOhms(value)).append(",")
                        .append("\"datasheetUrl\":").append(jsonText(datasheet)).append(",")
                        .append("\"allData\":").append(jsonMap(record))
                        .append("}");
                }

                json.append("]");

                sendText(exchange, json.toString(), 200);

            } catch (Exception e) {

                e.printStackTrace();

                sendText(
                    exchange,
                    "{\"error\":\"Unable to read inventory CSV\"}",
                    500
                );
            }
        });

        // =====================================
        // USE STOCK API
        // =====================================

        server.createContext("/api/use-stock", exchange -> {

            if (!exchange.getRequestMethod().equalsIgnoreCase("POST")) {

                sendText(
                    exchange,
                    "{\"success\":false,\"message\":\"POST method required\"}",
                    405
                );

                return;
            }

            try {

                String requestBody = new String(
                    exchange.getRequestBody().readAllBytes(),
                    StandardCharsets.UTF_8
                );

                Map<String, String> form = parseForm(requestBody);

                String uniqueCode = form.getOrDefault("uniqueCode", "").trim();
                String projectName = form.getOrDefault("projectName", "").trim();
                int usedQuantity = number(form.getOrDefault("usedQuantity", "0"));

                if (uniqueCode.isEmpty()) {
                    sendText(exchange,
                        "{\"success\":false,\"message\":\"Please select a resistor\"}",
                        400);
                    return;
                }

                if (usedQuantity <= 0) {
                    sendText(exchange,
                        "{\"success\":false,\"message\":\"Enter a valid quantity\"}",
                        400);
                    return;
                }

                List<Map<String, String>> records = readCSV();

                Map<String, String> selectedRecord = null;

                for (Map<String, String> record : records) {

                    if (getValue(record, "unique code").equals(uniqueCode)) {
                        selectedRecord = record;
                        break;
                    }
                }

                if (selectedRecord == null) {
                    sendText(exchange,
                        "{\"success\":false,\"message\":\"Resistor not found\"}",
                        404);
                    return;
                }

                String key = stockKey(uniqueCode);

                synchronized (stockState) {

                    initializeStock(records);

                    int initialQuantity = getStockNumber(key, "initial");
                    int currentQuantity = getStockNumber(key, "current");

                    if (usedQuantity > currentQuantity) {

                        sendText(exchange,
                            "{\"success\":false,\"message\":\"Insufficient stock. Available quantity: "
                                + currentQuantity + "\"}",
                            400);

                        return;
                    }

                    int updatedQuantity = currentQuantity - usedQuantity;

                    stockState.setProperty(
                        "stock." + key + ".current",
                        String.valueOf(updatedQuantity)
                    );

                    saveStockState();

                    // Save usage history separately
                    appendUsageHistory(
                        uniqueCode,
                        getValue(selectedRecord, "value"),
                        getValue(selectedRecord, "package"),
                        projectName,
                        usedQuantity,
                        updatedQuantity
                    );

                    double reduction = initialQuantity > 0
                        ? ((initialQuantity - updatedQuantity) * 100.0)
                            / initialQuantity
                        : 0;

                    String status = getStockStatus(
                        initialQuantity,
                        updatedQuantity
                    );

                    // Send one email when a new threshold is crossed
                    String alertLevel = getNewAlertLevel(
                        key,
                        initialQuantity,
                        updatedQuantity
                    );

                    boolean emailSent = false;
                    String emailMessage = "No new alert.";

                    if (!alertLevel.isEmpty()) {

                        try {

                            sendStockEmail(
                                uniqueCode,
                                getValue(selectedRecord, "value"),
                                getValue(selectedRecord, "package"),
                                projectName,
                                initialQuantity,
                                updatedQuantity,
                                reduction,
                                alertLevel
                            );

                            markAlertSent(
                                key,
                                initialQuantity,
                                updatedQuantity
                            );

                            emailSent = true;
                            emailMessage = "Email notification sent.";

                        } catch (Exception emailError) {

                            emailError.printStackTrace();

                            emailMessage =
                                "Stock updated, but email could not be sent. Check email settings.";
                        }
                    }

                    String response =
                        "{"
                        + "\"success\":true,"
                        + "\"message\":\"Stock updated successfully\","
                        + "\"uniqueCode\":" + jsonText(uniqueCode) + ","
                        + "\"initialQuantity\":" + initialQuantity + ","
                        + "\"usedQuantity\":" + usedQuantity + ","
                        + "\"remainingQuantity\":" + updatedQuantity + ","
                        + "\"stockReductionPercent\":" + reduction + ","
                        + "\"stockStatus\":" + jsonText(status) + ","
                        + "\"emailSent\":" + emailSent + ","
                        + "\"emailMessage\":" + jsonText(emailMessage)
                        + "}";

                    sendText(exchange, response, 200);
                }

            } catch (Exception e) {

                e.printStackTrace();

                sendText(
                    exchange,
                    "{\"success\":false,\"message\":\"Unable to update stock\"}",
                    500
                );
            }
        });

        server.start();

        System.out.println("Website started successfully!");

        System.out.println(
            "Open: http://127.0.0.1:" +
            server.getAddress().getPort()
        );
    }


    // =====================================
    // LOAD STOCK STATE
    // =====================================

    static void loadStockState() throws IOException {

        Path path = Path.of(STOCK_FILE);

        if (Files.exists(path)) {

            try (InputStream input = Files.newInputStream(path)) {
                stockState.load(input);
            }
        }
    }


    // =====================================
    // INITIALIZE STOCK FROM CSV
    // =====================================

    static void initializeStock(
        List<Map<String, String>> records
    ) throws IOException {

        boolean changed = false;

        for (Map<String, String> record : records) {

            String uniqueCode = getValue(record, "unique code");

            if (uniqueCode.isEmpty()) {
                continue;
            }

            String key = stockKey(uniqueCode);

            String initialKey = "stock." + key + ".initial";
            String currentKey = "stock." + key + ".current";

            if (!stockState.containsKey(initialKey)) {

                int csvQuantity = number(
                    getValue(record, "quantity")
                );

                stockState.setProperty(
                    initialKey,
                    String.valueOf(csvQuantity)
                );

                stockState.setProperty(
                    currentKey,
                    String.valueOf(csvQuantity)
                );

                changed = true;
            }

            // Handles an older or incomplete state file
            if (!stockState.containsKey(currentKey)) {

                stockState.setProperty(
                    currentKey,
                    stockState.getProperty(initialKey, "0")
                );

                changed = true;
            }
        }

        if (changed) {
            saveStockState();
        }
    }


    // =====================================
    // SAVE STOCK STATE
    // =====================================

    static void saveStockState() throws IOException {

        try (OutputStream output =
                 Files.newOutputStream(Path.of(STOCK_FILE))) {

            stockState.store(
                output,
                "Resistor Inventory Stock State"
            );
        }
    }


    // =====================================
    // STOCK KEY
    // =====================================

    static String stockKey(String uniqueCode) {

        return Base64.getUrlEncoder()
            .withoutPadding()
            .encodeToString(
                uniqueCode.getBytes(StandardCharsets.UTF_8)
            );
    }


    // =====================================
    // GET STOCK NUMBER
    // =====================================

    static int getStockNumber(String key, String type) {

        return number(
            stockState.getProperty(
                "stock." + key + "." + type,
                "0"
            )
        );
    }


    // =====================================
    // STOCK STATUS
    // =====================================

    static String getStockStatus(
        int initialQuantity,
        int currentQuantity
    ) {

        if (currentQuantity <= 0) {
            return "OUT_OF_STOCK";
        }

        if (initialQuantity <= 0) {
            return "NORMAL";
        }

        double reduction =
            ((initialQuantity - currentQuantity) * 100.0)
                / initialQuantity;

        if (reduction >= 80) {
            return "CRITICAL";
        }

        if (reduction >= 50) {
            return "LOW";
        }

        return "NORMAL";
    }


    // =====================================
    // FIND NEW ALERT LEVEL
    // =====================================

    static String getNewAlertLevel(
        String key,
        int initialQuantity,
        int currentQuantity
    ) {

        if (initialQuantity <= 0) {
            return "";
        }

        double reduction =
            ((initialQuantity - currentQuantity) * 100.0)
                / initialQuantity;

        if (
            currentQuantity <= 0 &&
            !stockState.getProperty(
                "alert." + key + ".OUT",
                "false"
            ).equals("true")
        ) {
            return "OUT OF STOCK";
        }

        if (
            reduction >= 80 &&
            !stockState.getProperty(
                "alert." + key + ".CRITICAL",
                "false"
            ).equals("true")
        ) {
            return "CRITICAL STOCK";
        }

        if (
            reduction >= 50 &&
            !stockState.getProperty(
                "alert." + key + ".LOW",
                "false"
            ).equals("true")
        ) {
            return "LOW STOCK";
        }

        return "";
    }


    // =====================================
    // MARK ALERTS AS SENT
    // =====================================

    static void markAlertSent(
        String key,
        int initialQuantity,
        int currentQuantity
    ) throws IOException {

        if (initialQuantity <= 0) {
            return;
        }

        double reduction =
            ((initialQuantity - currentQuantity) * 100.0)
                / initialQuantity;

        if (reduction >= 50) {
            stockState.setProperty(
                "alert." + key + ".LOW",
                "true"
            );
        }

        if (reduction >= 80) {
            stockState.setProperty(
                "alert." + key + ".CRITICAL",
                "true"
            );
        }

        if (currentQuantity <= 0) {
            stockState.setProperty(
                "alert." + key + ".OUT",
                "true"
            );
        }

        saveStockState();
    }


    // =====================================
    // SAVE USAGE HISTORY
    // =====================================

    static void appendUsageHistory(
        String uniqueCode,
        String value,
        String packageName,
        String projectName,
        int usedQuantity,
        int remainingQuantity
    ) throws IOException {

        Path path = Path.of(USAGE_FILE);

        boolean newFile = !Files.exists(path);

        try (BufferedWriter writer = Files.newBufferedWriter(
            path,
            StandardCharsets.UTF_8,
            StandardOpenOption.CREATE,
            StandardOpenOption.APPEND
        )) {

            if (newFile) {

                writer.write(
                    "Date,Unique Code,Value,Package,Project,Used Quantity,Remaining Quantity"
                );

                writer.newLine();
            }

            String date = java.time.LocalDateTime.now().toString();

            writer.write(
                csvCell(date) + "," +
                csvCell(uniqueCode) + "," +
                csvCell(value) + "," +
                csvCell(packageName) + "," +
                csvCell(projectName) + "," +
                usedQuantity + "," +
                remainingQuantity
            );

            writer.newLine();
        }
    }


    // =====================================
    // CSV CELL ESCAPE
    // =====================================

    static String csvCell(String value) {

        if (value == null) {
            value = "";
        }

        return "\"" + value.replace("\"", "\"\"") + "\"";
    }


    // =====================================
    // FORM DATA PARSER
    // =====================================

    static Map<String, String> parseForm(String body) {

        Map<String, String> result = new HashMap<>();

        if (body == null || body.isEmpty()) {
            return result;
        }

        for (String pair : body.split("&")) {

            String[] parts = pair.split("=", 2);

            String key = URLDecoder.decode(
                parts[0],
                StandardCharsets.UTF_8
            );

            String value = parts.length > 1
                ? URLDecoder.decode(
                    parts[1],
                    StandardCharsets.UTF_8
                )
                : "";

            result.put(key, value);
        }

        return result;
    }


    // =====================================
    // SEND STOCK EMAIL
    // =====================================

    static void sendStockEmail(
        String uniqueCode,
        String value,
        String packageName,
        String projectName,
        int initialQuantity,
        int currentQuantity,
        double reduction,
        String alertLevel
    ) throws Exception {

        String username = System.getenv("MAIL_USERNAME");
        String password = System.getenv("MAIL_APP_PASSWORD");
        String recipient = System.getenv("MAIL_TO");

        if (username == null || username.isBlank()
            || password == null || password.isBlank()) {

            throw new Exception(
                "MAIL_USERNAME or MAIL_APP_PASSWORD is missing."
            );
        }

        if (recipient == null || recipient.isBlank()) {
            recipient = username;
        }

        String subject = alertLevel + " - Resistor Inventory";

        String body =
            "Resistor Stock Alert\n\n"
            + "Alert: " + alertLevel + "\n"
            + "Unique Code: " + uniqueCode + "\n"
            + "Resistor Value: " + value + "\n"
            + "Package: " + packageName + "\n"
            + "Project: " + projectName + "\n"
            + "Initial Stock: " + initialQuantity + "\n"
            + "Remaining Stock: " + currentQuantity + "\n"
            + "Stock Reduction: " + String.format(Locale.US, "%.2f", reduction) + "%\n\n"
            + "Please check the resistor inventory.";

        try (
            SSLSocket socket = (SSLSocket)
                SSLSocketFactory.getDefault().createSocket(
                    "smtp.gmail.com",
                    465
                );

            BufferedReader reader = new BufferedReader(
                new InputStreamReader(
                    socket.getInputStream(),
                    StandardCharsets.UTF_8
                )
            );

            BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(
                    socket.getOutputStream(),
                    StandardCharsets.UTF_8
                )
            )
        ) {

            readSMTPResponse(reader, "220");

            smtpCommand(
                reader,
                writer,
                "EHLO localhost",
                "250"
            );

            smtpCommand(
                reader,
                writer,
                "AUTH LOGIN",
                "334"
            );

            smtpCommand(
                reader,
                writer,
                Base64.getEncoder().encodeToString(
                    username.getBytes(StandardCharsets.UTF_8)
                ),
                "334"
            );

            smtpCommand(
                reader,
                writer,
                Base64.getEncoder().encodeToString(
                    password.getBytes(StandardCharsets.UTF_8)
                ),
                "235"
            );

            smtpCommand(
                reader,
                writer,
                "MAIL FROM:<" + username + ">",
                "250"
            );

            smtpCommand(
                reader,
                writer,
                "RCPT TO:<" + recipient + ">",
                "250",
                "251"
            );

            smtpCommand(
                reader,
                writer,
                "DATA",
                "354"
            );

            String encodedSubject = "=?UTF-8?B?"
                + Base64.getEncoder().encodeToString(
                    subject.getBytes(StandardCharsets.UTF_8)
                )
                + "?=";

            writer.write("From: " + username + "\r\n");
            writer.write("To: " + recipient + "\r\n");
            writer.write("Subject: " + encodedSubject + "\r\n");
            writer.write("MIME-Version: 1.0\r\n");
            writer.write("Content-Type: text/plain; charset=UTF-8\r\n");
            writer.write("Content-Transfer-Encoding: 8bit\r\n");
            writer.write("\r\n");

            // SMTP dot-stuffing
            for (String line : body.split("\n")) {

                if (line.startsWith(".")) {
                    writer.write(".");
                }

                writer.write(line);
                writer.write("\r\n");
            }

            writer.write(".\r\n");
            writer.flush();

            readSMTPResponse(reader, "250");

            smtpCommand(
                reader,
                writer,
                "QUIT",
                "221"
            );
        }
    }


    // =====================================
    // SMTP COMMAND
    // =====================================

    static void smtpCommand(
        BufferedReader reader,
        BufferedWriter writer,
        String command,
        String... expectedCodes
    ) throws IOException {

        writer.write(command + "\r\n");
        writer.flush();

        readSMTPResponse(reader, expectedCodes);
    }


    // =====================================
    // SMTP RESPONSE
    // =====================================

    static void readSMTPResponse(
        BufferedReader reader,
        String... expectedCodes
    ) throws IOException {

        String line;
        String response = "";

        while ((line = reader.readLine()) != null) {

            response += line + "\n";

            if (line.length() >= 4 && line.charAt(3) == ' ') {
                break;
            }
        }

        if (line == null) {
            throw new IOException("SMTP server closed the connection.");
        }

        String code = line.substring(0, 3);

        boolean accepted = false;

        for (String expected : expectedCodes) {

            if (code.equals(expected)) {
                accepted = true;
                break;
            }
        }

        if (!accepted) {
            throw new IOException(
                "SMTP error. Expected "
                + Arrays.toString(expectedCodes)
                + " but received: "
                + response
            );
        }
    }


    // =====================================
    // READ COMPLETE INVENTORY CSV
    // =====================================

    static List<Map<String, String>> readCSV() throws IOException {

        String csv = Files.readString(
            Path.of(CSV_FILE),
            StandardCharsets.UTF_8
        );

        if (csv.startsWith("\uFEFF")) {
            csv = csv.substring(1);
        }

        List<String[]> rows = parseCSV(csv);

        int headerRow = -1;

        for (int i = 0; i < rows.size(); i++) {

            Set<String> headers = new HashSet<>();

            for (String column : rows.get(i)) {
                headers.add(normalizeHeader(column));
            }

            if (
                headers.contains("unique code") &&
                headers.contains("category") &&
                headers.contains("package") &&
                headers.contains("value") &&
                headers.contains("location") &&
                headers.contains("quantity") &&
                headers.contains("datasheet url")
            ) {
                headerRow = i;
                break;
            }
        }

        if (headerRow == -1) {
            throw new IOException("Inventory CSV headings not found");
        }

        String[] header = rows.get(headerRow);

        List<Map<String, String>> records = new ArrayList<>();

        for (int i = headerRow + 1; i < rows.size(); i++) {

            String[] row = rows.get(i);

            Map<String, String> record = new LinkedHashMap<>();

            for (int j = 0; j < header.length; j++) {

                String columnName = header[j].trim();

                if (columnName.isEmpty()) {
                    continue;
                }

                String cellValue =
                    j < row.length ? row[j].trim() : "";

                record.put(columnName, cellValue);
            }

            if (!isEmptyRow(row)) {
                records.add(record);
            }
        }

        return records;
    }


    // =====================================
    // NORMALIZE HEADER
    // =====================================

    static String normalizeHeader(String value) {

        return value.replace("\uFEFF", "")
            .trim()
            .toLowerCase(Locale.ROOT);
    }


    // =====================================
    // GET VALUE USING HEADER NAME
    // =====================================

    static String getValue(
        Map<String, String> record,
        String headerName
    ) {

        for (Map.Entry<String, String> entry : record.entrySet()) {

            if (normalizeHeader(entry.getKey()).equals(headerName)) {
                return entry.getValue();
            }
        }

        return "";
    }


    // =====================================
    // COMPLETE RECORD JSON
    // =====================================

    static String jsonMap(Map<String, String> record) {

        StringBuilder json = new StringBuilder("{");

        int count = 0;

        for (Map.Entry<String, String> entry : record.entrySet()) {

            if (count++ > 0) {
                json.append(",");
            }

            json.append(jsonText(entry.getKey()))
                .append(":")
                .append(jsonText(entry.getValue()));
        }

        json.append("}");

        return json.toString();
    }


    // =====================================
    // CSV PARSER
    // =====================================

    static List<String[]> parseCSV(String csv) {

        List<String[]> rows = new ArrayList<>();

        List<String> row = new ArrayList<>();

        StringBuilder field = new StringBuilder();

        boolean inQuotes = false;

        for (int i = 0; i < csv.length(); i++) {

            char c = csv.charAt(i);

            if (c == '"') {

                if (
                    inQuotes &&
                    i + 1 < csv.length() &&
                    csv.charAt(i + 1) == '"'
                ) {

                    field.append('"');
                    i++;

                } else {

                    inQuotes = !inQuotes;
                }

            } else if (c == ',' && !inQuotes) {

                row.add(field.toString());
                field.setLength(0);

            } else if (
                (c == '\n' || c == '\r') &&
                !inQuotes
            ) {

                row.add(field.toString());

                if (!isEmptyRow(row.toArray(new String[0]))) {
                    rows.add(row.toArray(new String[0]));
                }

                row = new ArrayList<>();
                field.setLength(0);

                if (
                    c == '\r' &&
                    i + 1 < csv.length() &&
                    csv.charAt(i + 1) == '\n'
                ) {
                    i++;
                }

            } else {

                field.append(c);
            }
        }

        if (field.length() > 0 || !row.isEmpty()) {

            row.add(field.toString());

            if (!isEmptyRow(row.toArray(new String[0]))) {
                rows.add(row.toArray(new String[0]));
            }
        }

        return rows;
    }


    // =====================================
    // OHMS PARSING
    // =====================================

    static double parseOhms(String value) {

        if (value == null) {
            return 0;
        }

        String text = value.toUpperCase(Locale.ROOT).trim();

        text = text.replaceAll(
            "[,;]\\s*\\d+(?:\\.\\d+)?[%&]?$",
            ""
        );

        text = text.replaceAll(
            "(?:±|\\+/-)\\s*\\d+(?:\\.\\d+)?%?",
            ""
        );

        text = text.replaceAll(
            "\\s*\\d+(?:\\.\\d+)?%$",
            ""
        );

        text = text.replace("OHMS", "")
                   .replace("OHM", "")
                   .replace("Ω", "")
                   .replaceAll("\\s+", "");

        text = text.replace("E", "R");

        try {

            if (text.matches("\\d+[RKM]\\d+")) {

                char unit =
                    text.replaceAll("\\d", "").charAt(0);

                String[] parts = text.split("[RKM]");

                double first = Double.parseDouble(parts[0]);
                double last = Double.parseDouble(parts[1]);

                double multiplier =
                    unit == 'K' ? 1000 :
                    unit == 'M' ? 1000000 : 1;

                return (
                    first +
                    last / Math.pow(10, parts[1].length())
                ) * multiplier;
            }

            double multiplier = 1;

            if (text.endsWith("K")) {

                multiplier = 1000;
                text = text.substring(0, text.length() - 1);

            } else if (text.endsWith("M")) {

                multiplier = 1000000;
                text = text.substring(0, text.length() - 1);

            } else if (text.endsWith("R")) {

                text = text.substring(0, text.length() - 1);
            }

            return Double.parseDouble(text) * multiplier;

        } catch (Exception e) {

            return 0;
        }
    }


    // =====================================
    // EMPTY ROW CHECK
    // =====================================

    static boolean isEmptyRow(String[] row) {

        for (String item : row) {

            if (item != null && !item.trim().isEmpty()) {
                return false;
            }
        }

        return true;
    }


    // =====================================
    // QUANTITY CONVERSION
    // =====================================

    static int number(String value) {

        try {

            return Integer.parseInt(value.trim());

        } catch (Exception e) {

            return 0;
        }
    }


    // =====================================
    // JSON CONVERSION
    // =====================================

    static String jsonText(String value) {

        if (value == null) {
            value = "";
        }

        StringBuilder result = new StringBuilder("\"");

        for (char c : value.toCharArray()) {

            switch (c) {

                case '"':
                    result.append("\\\"");
                    break;

                case '\\':
                    result.append("\\\\");
                    break;

                case '\n':
                    result.append("\\n");
                    break;

                case '\r':
                    result.append("\\r");
                    break;

                case '\t':
                    result.append("\\t");
                    break;

                case '\b':
                    result.append("\\b");
                    break;

                case '\f':
                    result.append("\\f");
                    break;

                default:

                    if (c < 32) {

                        result.append(
                            String.format("\\u%04x", (int) c)
                        );

                    } else {

                        result.append(c);
                    }
            }
        }

        return result.append("\"").toString();
    }


    // =====================================
    // SEND FILE
    // =====================================

    static void sendFile(
        HttpExchange exchange,
        String fileName,
        String type
    ) throws IOException {

        byte[] data = Files.readAllBytes(Path.of(fileName));

        exchange.getResponseHeaders().set(
            "Content-Type",
            type + "; charset=UTF-8"
        );

        exchange.sendResponseHeaders(200, data.length);

        try (OutputStream out = exchange.getResponseBody()) {
            out.write(data);
        }
    }


    // =====================================
    // SEND RESPONSE
    // =====================================

    static void sendText(
        HttpExchange exchange,
        String text,
        int status
    ) throws IOException {

        byte[] data = text.getBytes(StandardCharsets.UTF_8);

        exchange.getResponseHeaders().set(
            "Content-Type",
            "application/json; charset=UTF-8"
        );

        exchange.sendResponseHeaders(status, data.length);

        try (OutputStream out = exchange.getResponseBody()) {
            out.write(data);
        }
    }
}