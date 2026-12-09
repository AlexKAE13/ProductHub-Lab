package ru.eltex.producthub.configurator;

import java.io.ByteArrayOutputStream;
import java.io.IOException;

import org.apache.poi.common.usermodel.HyperlinkType;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

@Service
@PreAuthorize("hasAnyRole('PRODUCT','SERVICE_CENTER','SALES','RND','HEAD','ADMIN')")
public class ComparisonExportService {
    public byte[] pdf(ComparisonReport report) throws IOException {
        return ComparisonPdf.render(report);
    }

    public byte[] xlsx(ComparisonReport report) throws IOException {
        try (var book = new XSSFWorkbook(); var out = new ByteArrayOutputStream()) {
            var body = book.createCellStyle();
            body.setWrapText(true);
            body.setVerticalAlignment(VerticalAlignment.TOP);
            var heading = book.createCellStyle();
            heading.cloneStyleFrom(body);
            var bold = book.createFont();
            bold.setBold(true);
            heading.setFont(bold);
            var sheet = book.createSheet(ComparisonReport.label("sheet"));
            int columns = report.models().size();
            sheet.setColumnWidth(0, 34 * 256);
            for (int c = 1; c <= columns; c++) sheet.setColumnWidth(c, 32 * 256);
            var title = sheet.createRow(0);
            text(title, 0, report.caption(), heading);
            sheet.addMergedRegion(new CellRangeAddress(0, 0, 0, columns));
            var header = sheet.createRow(1);
            text(header, 0, ComparisonReport.label("parameter"), heading);
            for (int i = 0; i < columns; i++) text(header, i + 1, report.models().get(i).name(), heading);
            sheet.createFreezePane(1, 2);
            sheet.setRepeatingRows(new CellRangeAddress(0, 1, -1, -1));
            String group = "";
            for (var line : report.rows()) {
                if (!group.equals(line.group())) {
                    group = line.group();
                    var row = sheet.createRow(sheet.getLastRowNum() + 1);
                    text(row, 0, group, heading);
                    sheet.addMergedRegion(new CellRangeAddress(row.getRowNum(), row.getRowNum(), 0, columns));
                }
                var row = sheet.createRow(sheet.getLastRowNum() + 1);
                text(row, 0, line.heading(), body);
                for (int i = 0; i < columns; i++) {
                    var value = line.cells().get(i);
                    var cell = text(row, i + 1, value.text(), body);
                    if (value.number() != null) cell.setCellValue(value.number());
                }
            }
            if (report.models().stream().anyMatch(m -> !m.source().isEmpty())) {
                var sources = book.createSheet(ComparisonReport.label("sources"));
                sources.setColumnWidth(0, 44 * 256);
                sources.setColumnWidth(1, 80 * 256);
                var names = sources.createRow(0);
                text(names, 0, ComparisonReport.label("common.model"), heading);
                text(names, 1, ComparisonReport.label("source"), heading);
                for (var model : report.models()) {
                    if (model.source().isEmpty()) continue;
                    var row = sources.createRow(sources.getLastRowNum() + 1);
                    text(row, 0, model.name(), body);
                    var cell = text(row, 1, model.source(), body);
                    var link = book.getCreationHelper().createHyperlink(HyperlinkType.URL);
                    link.setAddress(model.source());
                    cell.setHyperlink(link);
                }
            }
            book.write(out);
            return out.toByteArray();
        }
    }

    private Cell text(Row row, int column, String value, CellStyle style) {
        var cell = row.createCell(column);
        cell.setCellStyle(style);
        cell.setCellValue(value);
        return cell;
    }
}
