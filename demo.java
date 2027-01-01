
import com.sun.net.httpserver.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.*;

public class demo {

    static String CSV_FILE = "Electronics Lab Inventory - Resistor.csv";

    public static void main(String[] args) throws Exception {

        HttpServer server = HttpServer.create(
            new InetSocketAddress("127.0.0.1", 0), 0
        );

        server.createContext("/", e ->
            sendFile(e, "index.html", "text/html")
        );

        server.createContext("/style.css", e ->
            sendFile(e, "style.css", "text/css")
        );

        server.createContext("/script.js", e ->
            sendFile(e, "script.js", "application/javascript")
        );

        // INVENTORY API
        server.createContext("/api/inventory", e -> {

            try {

                List<String[]> records = readCSV();

                StringBuilder json = new StringBuilder("[");

                for (int i = 0; i < records.size(); i++) {

                    if (i > 0) json.append(",");

                    json.append(recordJSON(records.get(i)));

                }

                json.append("]");

                sendText(e, json.toString(), 200);

            } catch (Exception ex) {

                ex.printStackTrace();

                sendText(e,
                    "{\"error\":\"Unable to read inventory\"}", 500);

            }

        });

        // COMPONENT SEARCH API
        server.createContext("/api/component", e -> {

            try {

                String query = e.getRequestURI().getRawQuery();

                String reference = "";

                if (query != null) {

                    for (String param : query.split("&")) {

                        String[] parts = param.split("=", 2);

                        if (parts.length == 2 &&
                            parts[0].equals("reference")) {

                            reference = URLDecoder.decode(
                                parts[1], StandardCharsets.UTF_8
                            );

                        }

                    }

                }

                reference = reference.trim();

                if (reference.isEmpty()) {

                    sendText(e,
                        "{\"found\":false,\"records\":[]}", 400);

                    return;

                }

                List<String[]> records = readCSV();

                double searchValue = parseOhms(reference);

                List<String> matches = new ArrayList<>();

                for (String[] r : records) {

                    String code = r[0].trim();
                    String value = r[3].trim();

                    boolean codeMatch =
                        code.equalsIgnoreCase(reference);

                    double inventoryValue = parseOhms(value);

                    boolean valueMatch =
                        !Double.isNaN(searchValue) &&
                        !Double.isNaN(inventoryValue) &&
                        Math.abs(searchValue - inventoryValue) < 0.000001;

                    if (codeMatch || valueMatch) {

                        matches.add(recordJSON(r));

                    }

                }

                boolean found = !matches.isEmpty();

                String json =
                    "{\"found\":" + found +
                    ",\"records\":[" +
                    String.join(",", matches) +
                    "]}";

                System.out.println(
                    "Search: " + reference +
                    " | Converted: " + searchValue +
                    " | Matches: " + matches.size()
                );

                sendText(e, json, 200);

            } catch (Exception ex) {

                ex.printStackTrace();

                sendText(e,
                    "{\"found\":false,\"records\":[],\"error\":\"Search failed\"}",
                    500);

            }

        });

        server.start();

        System.out.println("Website started successfully!");

        System.out.println(
            "Open http://127.0.0.1:" +
            server.getAddress().getPort()
        );

    }

    // RECORD JSON
    static String recordJSON(String[] r) {

        return "{"
            + "\"uniqueCode\":" + jsonText(r[0]) + ","
            + "\"category\":" + jsonText(r[1]) + ","
            + "\"package\":" + jsonText(r[2]) + ","
            + "\"value\":" + jsonText(r[3]) + ","
            + "\"location\":" + jsonText(r[4]) + ","
            + "\"quantity\":" + jsonText(r[5]) + ","
            + "\"quantityNumber\":" + number(r[5]) + ","
            + "\"datasheetUrl\":" + jsonText(r[6])
            + "}";

    }

    // READ CSV
    static List<String[]> readCSV() throws IOException {

        String csv = Files.readString(
            Path.of(CSV_FILE),
            StandardCharsets.UTF_8
        );

        if (csv.startsWith("\uFEFF")) {
            csv = csv.substring(1);
        }

        List<String[]> rows = parseCSV(csv);

        Map<String, Integer> columns = new HashMap<>();

        int headerRow = -1;

        for (int i = 0; i < rows.size(); i++) {

            String[] row = rows.get(i);

            Map<String, Integer> current = new HashMap<>();

            for (int j = 0; j < row.length; j++) {

                String name = row[j].trim()
                    .toLowerCase(Locale.ROOT);

                if (!name.isEmpty()) {
                    current.put(name, j);
                }

            }

            if (current.containsKey("unique code")
                && current.containsKey("category")
                && current.containsKey("package")
                && current.containsKey("value")
                && current.containsKey("location")
                && current.containsKey("quantity")
                && current.containsKey("datasheet url")) {

                headerRow = i;
                columns = current;
                break;

            }

        }

        if (headerRow == -1) {
            throw new IOException("CSV headings not found");
        }

        List<String[]> records = new ArrayList<>();

        for (int i = headerRow + 1; i < rows.size(); i++) {

            String[] row = rows.get(i);

            String[] record = {

                getColumn(row, columns, "unique code"),
                getColumn(row, columns, "category"),
                getColumn(row, columns, "package"),
                getColumn(row, columns, "value"),
                getColumn(row, columns, "location"),
                getColumn(row, columns, "quantity"),
                getColumn(row, columns, "datasheet url")

            };

            if (!isEmptyRow(record)) {
                records.add(record);
            }

        }

        return records;

    }

    // GET COLUMN
    static String getColumn(
        String[] row,
        Map<String, Integer> columns,
        String name
    ) {

        int index = columns.getOrDefault(name, -1);

        if (index >= 0 && index < row.length) {
            return row[index].trim();
        }

        return "";

    }

    // CSV PARSER
    static List<String[]> parseCSV(String csv) {

        List<String[]> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder field = new StringBuilder();

        boolean inQuotes = false;

        for (int i = 0; i < csv.length(); i++) {

            char c = csv.charAt(i);

            if (c == '"') {

                if (inQuotes &&
                    i + 1 < csv.length() &&
                    csv.charAt(i + 1) == '"') {

                    field.append('"');
                    i++;

                } else {

                    inQuotes = !inQuotes;

                }

            }

            else if (c == ',' && !inQuotes) {

                row.add(field.toString());
                field.setLength(0);

            }

            else if ((c == '\n' || c == '\r') && !inQuotes) {

                row.add(field.toString());
                rows.add(row.toArray(new String[0]));

                row = new ArrayList<>();
                field.setLength(0);

                if (c == '\r' &&
                    i + 1 < csv.length() &&
                    csv.charAt(i + 1) == '\n') {

                    i++;

                }

            }

            else {

                field.append(c);

            }

        }

        if (field.length() > 0 || !row.isEmpty()) {

            row.add(field.toString());
            rows.add(row.toArray(new String[0]));

        }

        return rows;

    }

    // EMPTY ROW
    static boolean isEmptyRow(String[] row) {

        for (String item : row) {

            if (item != null && !item.trim().isEmpty()) {
                return false;
            }

        }

        return true;

    }

    // QUANTITY
    static int number(String value) {

        try {

            return Integer.parseInt(value.trim());

        } catch (Exception e) {

            return 0;

        }

    }

    // OHMS CONVERSION
    static double parseOhms(String value) {

        if (value == null || value.trim().isEmpty()) {
            return Double.NaN;
        }

        String text = value.toUpperCase(Locale.ROOT)
            .trim()
            .replace("OHMS", "")
            .replace("OHM", "")
            .replace("Ω", "")
            .replaceAll("\\s+", "");

        if (text.matches("0E(?:0)?")) {
            return 0;
        }

        Matcher m = Pattern.compile(
            "^([0-9]+(?:\\.[0-9]+)?)([RKM]?)([0-9]*)$"
        ).matcher(text);

        if (!m.matches()) {
            return Double.NaN;
        }

        try {

            double base = Double.parseDouble(m.group(1));

            String suffix = m.group(2);
            String decimal = m.group(3);

            double multiplier = 1;

            if (suffix.equals("K")) multiplier = 1000;
            if (suffix.equals("M")) multiplier = 1000000;

            if (suffix.equals("R") && !decimal.isEmpty()) {

                return base + Double.parseDouble(decimal)
                    / Math.pow(10, decimal.length());

            }

            double result = base * multiplier;

            if (!decimal.isEmpty()) {

                result += Double.parseDouble(decimal)
                    * multiplier / Math.pow(10, decimal.length());

            }

            return result;

        } catch (Exception e) {

            return Double.NaN;

        }

    }

    // JSON TEXT
    static String jsonText(String value) {

        if (value == null) value = "";

        StringBuilder result = new StringBuilder("\"");

        for (char c : value.toCharArray()) {

            switch (c) {

                case '"': result.append("\\\""); break;
                case '\\': result.append("\\\\"); break;
                case '\n': result.append("\\n"); break;
                case '\r': result.append("\\r"); break;
                case '\t': result.append("\\t"); break;
                case '\b': result.append("\\b"); break;
                case '\f': result.append("\\f"); break;

                default:

                    if (c < 32) {
                        result.append(String.format("\\u%04x", (int)c));
                    } else {
                        result.append(c);
                    }

            }

        }

        result.append("\"");

        return result.toString();

    }

    // SEND FILE
    static void sendFile(
        HttpExchange exchange,
        String fileName,
        String type
    ) throws IOException {

        byte[] data = Files.readAllBytes(Path.of(fileName));

        exchange.getResponseHeaders().set(
            "Content-Type", type + "; charset=UTF-8"
        );

        exchange.sendResponseHeaders(200, data.length);

        try (OutputStream out = exchange.getResponseBody()) {
            out.write(data);
        }

    }

    // SEND RESPONSE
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





