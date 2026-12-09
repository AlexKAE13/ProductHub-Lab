package ru.eltex.producthub.configurator;

import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import java.util.Locale;
import java.util.ResourceBundle;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

public record ComparisonReport(
        @NotBlank @Pattern(regexp = "[a-z][a-z0-9_]{0,40}") String profile,
        @NotBlank @Size(max = 200) String title,
        boolean differences, @NotNull LocalDate date,
        @NotNull @Size(min = 2, max = 5) List<@NotNull @Valid Model> models,
        @NotNull @Size(min = 1, max = 466) List<@NotNull @Valid Line> rows) {

    private static final ResourceBundle LABELS = ResourceBundle.getBundle("messages", Locale.forLanguageTag("ru"));

    static String label(String key) { return LABELS.getString("cfg." + key); }

    String caption() {
        return title + " · " + label(differences ? "diff" : "allFilled") + " · " + date;
    }

    public record Model(@NotBlank @Size(max = 800) String name, @NotNull @Size(max = 4096) String source) {
        @AssertTrue
        public boolean isSafeSource() {
            if (source == null || source.isEmpty()) return true;
            try {
                var uri = URI.create(source);
                return ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))
                        && uri.getRawAuthority() != null;
            } catch (IllegalArgumentException ex) { return false; }
        }
    }

    public record Line(@NotBlank @Size(max = 200) String group, @NotBlank @Size(max = 300) String label,
                       boolean review, @NotNull @Size(min = 2, max = 5) List<@NotNull @Valid Cell> cells) {
        String heading() { return review ? label + "\n" + ComparisonReport.label("review") : label; }
    }

    public record Cell(@NotNull @Size(max = 32767) String text, Double number) {
        @AssertTrue
        public boolean isFinite() { return number == null || Double.isFinite(number); }
    }

    @AssertTrue
    public boolean isRectangular() {
        if (models == null || rows == null) return false;
        int chars = 0;
        for (var row : rows) {
            if (row == null || row.cells == null || row.cells.size() != models.size()) return false;
            for (var cell : row.cells) {
                if (cell == null || cell.text == null) return false;
                chars += cell.text.length();
                if (chars > 1_000_000) return false;
            }
        }
        return true;
    }
}
