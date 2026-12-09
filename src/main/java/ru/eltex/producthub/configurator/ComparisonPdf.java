package ru.eltex.producthub.configurator;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.interactive.action.PDActionURI;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDAnnotationLink;
import org.apache.pdfbox.pdmodel.interactive.annotation.PDBorderStyleDictionary;

/** A single text grid; page breaks repeat its model headers, including for a continued long row. */
final class ComparisonPdf implements AutoCloseable {
    private static final float MARGIN = 28, PAD = 5, FONT = 10, LEADING = 13;
    private final ComparisonReport report;
    private final PDDocument document;
    private final PDType0Font font;
    private final PDRectangle pageSize;
    private final float width;
    private final float[] columns;
    private final Map<Integer, Float> widths = new HashMap<>();
    private PDPageContentStream stream;
    private float y;

    static byte[] render(ComparisonReport report) throws IOException {
        try (var doc = new PDDocument();
             var fontData = Objects.requireNonNull(ComparisonPdf.class.getResourceAsStream("/configurator/fonts/LiberationSans-Regular.ttf"));
             var pdf = new ComparisonPdf(report, doc, PDType0Font.load(doc, fontData));
             var out = new ByteArrayOutputStream()) {
            pdf.write();
            pdf.close();
            doc.save(out);
            return out.toByteArray();
        }
    }

    private ComparisonPdf(ComparisonReport report, PDDocument document, PDType0Font font) {
        this.report = report;
        this.document = document;
        this.font = font;
        var paper = report.models().size() >= 4 ? PDRectangle.A3 : PDRectangle.A4;
        pageSize = new PDRectangle(paper.getHeight(), paper.getWidth());
        width = pageSize.getWidth() - 2 * MARGIN;
        columns = new float[report.models().size() + 1];
        columns[0] = width * .22f;
        java.util.Arrays.fill(columns, 1, columns.length, (width - columns[0]) / report.models().size());
    }

    private void write() throws IOException {
        newPage();
        String group = "";
        for (var row : report.rows()) {
            if (!group.equals(row.group())) {
                if (y - MARGIN < 5 * LEADING) newPage();
                group = row.group();
                band(group);
            }
            var cells = new ArrayList<String>();
            cells.add(row.heading());
            row.cells().forEach(cell -> cells.add(cell.text()));
            row(cells);
        }
        if (report.models().stream().anyMatch(model -> !model.source().isEmpty())) {
            if (y - MARGIN < 5 * LEADING) newPage();
            band(ComparisonReport.label("sources"));
            for (var model : report.models()) {
                if (model.source().isEmpty()) continue;
                for (var line : wrap(model.name().replace('\n',' ') + " · " + model.source(), width - 2 * PAD)) {
                    if (y - MARGIN < 2 * LEADING) newPage();
                    line(line, MARGIN + PAD, y - FONT);
                    sourceLink(model.source(), line);
                    y -= LEADING;
                }
                y -= PAD;
            }
        }
    }

    private void sourceLink(String source, String line) throws IOException {
        var action = new PDActionURI();
        action.setURI(source);
        var link = new PDAnnotationLink();
        link.setAction(action);
        link.setRectangle(new PDRectangle(MARGIN + PAD, y - LEADING, font.getStringWidth(line) * FONT / 1000, LEADING));
        var border = new PDBorderStyleDictionary();
        border.setWidth(0);
        link.setBorderStyle(border);
        document.getPage(document.getNumberOfPages() - 1).getAnnotations().add(link);
    }

    private void newPage() throws IOException {
        close();
        var page = new PDPage(pageSize);
        document.addPage(page);
        stream = new PDPageContentStream(document, page);
        y = pageSize.getHeight() - MARGIN;
        line(report.caption(), MARGIN, y);
        y -= 18;
        var names = new ArrayList<String>();
        names.add(ComparisonReport.label("parameter"));
        report.models().forEach(model -> names.add(model.name()));
        var header = lines(names);
        block(header, 0, height(header), true);
    }

    private void band(String name) throws IOException {
        var lines = wrap(name, width - 2 * PAD);
        for (var text : lines) {
            line(text, MARGIN + PAD, y - FONT - PAD);
            y -= LEADING;
        }
        y -= 2 * PAD;
    }

    private List<List<String>> lines(List<String> cells) throws IOException {
        var result = new ArrayList<List<String>>();
        for (int i = 0; i < cells.size(); i++) result.add(wrap(cells.get(i), columns[i] - 2 * PAD));
        return result;
    }

    private static int height(List<List<String>> lines) {
        return lines.stream().mapToInt(List::size).max().orElse(1);
    }

    private void row(List<String> cells) throws IOException {
        var lines = lines(cells);
        int height = height(lines), offset = 0;
        if (y - MARGIN < height * LEADING + 2 * PAD) newPage();
        while (offset < height) {
            int fit = (int) ((y - MARGIN - 2 * PAD) / LEADING);
            if (fit < 1) throw new IOException("Comparison header exceeds page height");
            int count = Math.min(fit, height - offset);
            block(lines, offset, count, false);
            offset += count;
            if (offset < height) newPage();
        }
    }

    private void block(List<List<String>> lines, int offset, int count, boolean header) throws IOException {
        float bottom = y - count * LEADING - 2 * PAD;
        if (header) {
            stream.setNonStrokingColor(.94f);
            stream.addRect(MARGIN, bottom, width, y - bottom);
            stream.fill();
            stream.setNonStrokingColor(0f);
        }
        float x = MARGIN;
        for (int i = 0; i < lines.size(); i++) {
            for (int j = 0; j < count && offset + j < lines.get(i).size(); j++)
                line(lines.get(i).get(offset + j), x + PAD, y - PAD - FONT - j * LEADING);
            stream.setStrokingColor(.82f);
            stream.setLineWidth(.4f);
            stream.addRect(x, bottom, columns[i], y - bottom);
            stream.stroke();
            x += columns[i];
        }
        y = bottom;
    }

    private void line(String text, float x, float baseline) throws IOException {
        stream.beginText();
        stream.setFont(font, FONT);
        stream.newLineAtOffset(x, baseline);
        stream.showText(text);
        stream.endText();
    }

    private List<String> wrap(String value, float limit) throws IOException {
        var lines = new ArrayList<String>();
        for (String paragraph : value.replace('\t', ' ').split("\\R", -1)) {
            int start = 0, pos = 0, space = -1;
            float used = 0;
            while (pos < paragraph.length()) {
                int cp = paragraph.codePointAt(pos);
                Float advance = widths.get(cp);
                if (advance == null) {
                    advance = font.getStringWidth(Character.toString(cp)) * FONT / 1000;
                    widths.put(cp, advance);
                }
                if (used + advance > limit && pos > start) {
                    int end = space > start ? space : pos;
                    lines.add(paragraph.substring(start, end).stripTrailing());
                    start = end;
                    while (start < paragraph.length() && paragraph.charAt(start) == ' ') start++;
                    pos = start; space = -1; used = 0;
                } else {
                    pos += Character.charCount(cp);
                    if (cp == ' ') space = pos;
                    used += advance;
                }
            }
            lines.add(paragraph.substring(start));
        }
        return lines;
    }

    @Override public void close() throws IOException {
        if (stream != null) { stream.close(); stream = null; }
    }
}
