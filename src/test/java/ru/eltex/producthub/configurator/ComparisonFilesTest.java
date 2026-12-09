package ru.eltex.producthub.configurator;

import static org.junit.jupiter.api.Assertions.*;

import java.io.ByteArrayInputStream;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

class ComparisonFilesTest {
    private final ComparisonExportService exporter = new ComparisonExportService();
    private final ComparisonReport report = new ComparisonReport("mes", "Коммутаторы MES", true,
            LocalDate.of(2026, 12, 8),
            IntStream.rangeClosed(1, 5).mapToObj(i -> new ComparisonReport.Model(
                    (i == 1 ? "Исходная\n" : "") + "Модель " + i, "https://example.org/" + i)).toList(),
            List.of(new ComparisonReport.Line("Параметры", "Проверка", true, List.of(
                    new ComparisonReport.Cell("0", 0d), new ComparisonReport.Cell("=TEST", null),
                    new ComparisonReport.Cell("Нет данных", null), new ComparisonReport.Cell("Не применимо", null),
                    new ComparisonReport.Cell("Измерение ".repeat(1200) + "Конец замера", null)))));

    @Test
    void spreadsheetOpensWithTypedCellsAndSources() throws Exception {
        try (var book = new XSSFWorkbook(new ByteArrayInputStream(exporter.xlsx(report)))) {
            var sheet = book.getSheetAt(0);
            assertTrue(sheet.getPaneInformation().isFreezePane());
            var row = sheet.getRow(3);
            assertEquals(CellType.NUMERIC, row.getCell(1).getCellType());
            assertEquals(0, row.getCell(1).getNumericCellValue());
            assertEquals(CellType.STRING, row.getCell(2).getCellType());
            assertEquals("=TEST", row.getCell(2).getStringCellValue());
            assertEquals("https://example.org/5", book.getSheet("Источники").getRow(5).getCell(1).getHyperlink().getAddress());
        }
    }

    @Test
    void pdfContinuesLongValuesAndRepeatsHeadersWithCyrillic() throws Exception {
        try (var doc = Loader.loadPDF(exporter.pdf(report))) {
            assertTrue(doc.getNumberOfPages() > 1);
            var stripper = new PDFTextStripper();
            String text = stripper.getText(doc);
            assertTrue(text.contains("Конец замера"));
            assertTrue(text.contains("https://example.org/5"));
            for (int page = 1; page <= doc.getNumberOfPages(); page++) {
                stripper.setStartPage(page);
                stripper.setEndPage(page);
                assertTrue(stripper.getText(doc).contains("Исходная"));
            }
        }
    }
}
