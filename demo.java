
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public class demo {

    static String CSV_FILE = "Electronics Lab Inventory - Resistor.csv";

    public static void main(String[] args) throws Exception {

        HttpServer server = HttpServer.create(
            new InetSocketAddress("127.0.0.1", 0), 0
        );

        server.createContext("/", exchange ->
            sendFile(exchange, "index.html", "text/html")
        );

        server.createContext("/script.js", exchange ->
            sendFile(exchange, "script.js", "application/javascript")
        );

        server.createContext("/api/inventory", exchange -> {

            try {

                List<Map<String, String>> records = readCSV();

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
                    String quantity = getValue(record, "quantity");
                    String datasheet = getValue(record, "datasheet url");

                    json.append("{")
                        .append("\"uniqueCode\":").append(jsonText(uniqueCode)).append(",")
                        .append("\"category\":").append(jsonText(category)).append(",")
                        .append("\"package\":").append(jsonText(packageName)).append(",")
                        .append("\"value\":").append(jsonText(value)).append(",")
                        .append("\"location\":").append(jsonText(location)).append(",")
                        .append("\"quantity\":").append(jsonText(quantity)).append(",")
                        .append("\"quantityNumber\":").append(number(quantity)).append(",")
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

        server.start();

        System.out.println("Website started successfully!");

        System.out.println(
            "Open: http://127.0.0.1:" +
            server.getAddress().getPort()
        );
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

            if (
                normalizeHeader(entry.getKey()).equals(headerName)
            ) {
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
