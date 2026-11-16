package com.travelplanner.server.auth;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 토큰 검증에 필요한 만큼만 해석하는 작은 JSON 파서.
 * 객체는 Map, 배열은 List, 숫자는 Long(정수) 또는 Double, 나머지는 String/Boolean/null 로 돌려준다.
 * 잘못된 JSON 이면 IllegalArgumentException 을 던진다.
 */
final class MiniJson {

    private static final int MAX_DEPTH = 32;

    private final String s;
    private int pos;

    private MiniJson(String s) {
        this.s = s;
    }

    static Object parse(String text) {
        MiniJson p = new MiniJson(text);
        p.skipWs();
        Object value = p.value(0);
        p.skipWs();
        if (p.pos != p.s.length()) {
            throw p.error("끝에 남은 글자가 있어요");
        }
        return value;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> parseObject(String text) {
        Object value = parse(text);
        if (value instanceof Map<?, ?> map) {
            return (Map<String, Object>) map;
        }
        throw new IllegalArgumentException("JSON 객체가 아니에요");
    }

    // ----- 값을 꺼내는 도우미 -----

    static String str(Map<String, Object> map, String key) {
        return map.get(key) instanceof String value ? value : null;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> obj(Map<String, Object> map, String key) {
        return map.get(key) instanceof Map<?, ?> value ? (Map<String, Object>) value : null;
    }

    static Long lng(Map<String, Object> map, String key) {
        Object value = map.get(key);
        if (value instanceof Long l) {
            return l;
        }
        if (value instanceof Double d) {
            return d.longValue();
        }
        return null;
    }

    /** true 이거나 "true" 문자열이면 참. */
    static boolean truthy(Object value) {
        return Boolean.TRUE.equals(value) || (value instanceof String s && s.equalsIgnoreCase("true"));
    }

    // ----- 파서 -----

    private Object value(int depth) {
        if (depth > MAX_DEPTH) {
            throw error("너무 깊게 중첩되어 있어요");
        }
        if (pos >= s.length()) {
            throw error("값이 없어요");
        }
        char c = s.charAt(pos);
        return switch (c) {
            case '{' -> object(depth);
            case '[' -> array(depth);
            case '"' -> string();
            case 't' -> literal("true", Boolean.TRUE);
            case 'f' -> literal("false", Boolean.FALSE);
            case 'n' -> literal("null", null);
            default -> number();
        };
    }

    private Map<String, Object> object(int depth) {
        expect('{');
        Map<String, Object> map = new LinkedHashMap<>();
        skipWs();
        if (peek() == '}') {
            pos++;
            return map;
        }
        while (true) {
            skipWs();
            String key = string();
            skipWs();
            expect(':');
            skipWs();
            map.put(key, value(depth + 1));
            skipWs();
            char c = next();
            if (c == ',') {
                continue;
            }
            if (c == '}') {
                return map;
            }
            throw error("',' 또는 '}' 가 필요해요");
        }
    }

    private List<Object> array(int depth) {
        expect('[');
        List<Object> list = new ArrayList<>();
        skipWs();
        if (peek() == ']') {
            pos++;
            return list;
        }
        while (true) {
            skipWs();
            list.add(value(depth + 1));
            skipWs();
            char c = next();
            if (c == ',') {
                continue;
            }
            if (c == ']') {
                return list;
            }
            throw error("',' 또는 ']' 가 필요해요");
        }
    }

    private String string() {
        expect('"');
        StringBuilder sb = new StringBuilder();
        while (true) {
            if (pos >= s.length()) {
                throw error("문자열이 끝나지 않았어요");
            }
            char c = s.charAt(pos++);
            if (c == '"') {
                return sb.toString();
            }
            if (c != '\\') {
                sb.append(c);
                continue;
            }
            if (pos >= s.length()) {
                throw error("잘못된 이스케이프예요");
            }
            char e = s.charAt(pos++);
            switch (e) {
                case '"', '\\', '/' -> sb.append(e);
                case 'b' -> sb.append('\b');
                case 'f' -> sb.append('\f');
                case 'n' -> sb.append('\n');
                case 'r' -> sb.append('\r');
                case 't' -> sb.append('\t');
                case 'u' -> {
                    if (pos + 4 > s.length()) {
                        throw error("잘못된 유니코드 이스케이프예요");
                    }
                    try {
                        sb.append((char) Integer.parseInt(s.substring(pos, pos + 4), 16));
                    } catch (NumberFormatException ex) {
                        throw error("잘못된 유니코드 이스케이프예요");
                    }
                    pos += 4;
                }
                default -> throw error("알 수 없는 이스케이프예요");
            }
        }
    }

    private Object number() {
        int start = pos;
        while (pos < s.length() && "+-0123456789.eE".indexOf(s.charAt(pos)) >= 0) {
            pos++;
        }
        String text = s.substring(start, pos);
        if (text.isEmpty()) {
            throw error("알 수 없는 값이에요");
        }
        try {
            if (text.indexOf('.') >= 0 || text.indexOf('e') >= 0 || text.indexOf('E') >= 0) {
                return Double.parseDouble(text);
            }
            return Long.parseLong(text);
        } catch (NumberFormatException e) {
            try {
                return Double.parseDouble(text);
            } catch (NumberFormatException ex) {
                throw error("잘못된 숫자예요");
            }
        }
    }

    private Object literal(String word, Object result) {
        if (!s.startsWith(word, pos)) {
            throw error("알 수 없는 값이에요");
        }
        pos += word.length();
        return result;
    }

    private void skipWs() {
        while (pos < s.length()) {
            char c = s.charAt(pos);
            if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
                pos++;
            } else {
                break;
            }
        }
    }

    private char peek() {
        if (pos >= s.length()) {
            throw error("갑자기 끝났어요");
        }
        return s.charAt(pos);
    }

    private char next() {
        char c = peek();
        pos++;
        return c;
    }

    private void expect(char expected) {
        if (next() != expected) {
            pos--;
            throw error("'" + expected + "' 가 필요해요");
        }
    }

    private IllegalArgumentException error(String message) {
        return new IllegalArgumentException("JSON 오류(" + pos + "번째 글자): " + message);
    }
}
