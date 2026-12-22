/* Small, dependency-free and HTML-escaping Markdown renderer for snapshot reports. */
(function () {
  "use strict";

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    var u = String(url || "").trim();
    if (/^(https?:|#|\/)/i.test(u)) return u;
    return "#";
  }

  function inline(s) {
    var text = escapeHtml(s);
    // Protect inline code first.
    var code = [];
    text = text.replace(/`([^`\n]+)`/g, function (_, v) {
      code.push("<code>" + v + "</code>");
      return "\u0000CODE" + (code.length - 1) + "\u0000";
    });
    text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, function (_, label, url) {
      return '<a href="' + safeUrl(url) + '" target="_blank" rel="noopener noreferrer">' + label + "</a>";
    });
    text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    text = text.replace(/(^|[\s(（])\*([^*\n]+)\*(?=[\s)）.,，。;；!?！？]|$)/g, "$1<em>$2</em>");
    text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    text = text.replace(/\u0000CODE(\d+)\u0000/g, function (_, i) { return code[Number(i)]; });
    return text;
  }

  function splitTableRow(line) {
    var s = line.trim();
    if (s.startsWith("|")) s = s.slice(1);
    if (s.endsWith("|")) s = s.slice(0, -1);
    // Split on unescaped pipes.
    var cells = [], cur = "", esc = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (esc) { cur += ch; esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === "|") { cells.push(cur.trim()); cur = ""; } else cur += ch;
    }
    cells.push(cur.trim());
    return cells;
  }

  function isTableSeparator(line) {
    var cells = splitTableRow(line);
    return cells.length > 0 && cells.every(function (c) { return /^:?-{2,}:?$/.test(c.replace(/\s/g, "")); });
  }

  function render(md) {
    if (!md) return "";
    var lines = String(md).replace(/\r\n?/g, "\n").split("\n");
    var out = [], i = 0;

    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) { i++; continue; }

      // Fenced code
      if (/^```/.test(line.trim())) {
        var lang = line.trim().slice(3).trim();
        var buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
        if (i < lines.length) i++;
        out.push('<pre class="md-code"' + (lang ? ' data-lang="' + escapeHtml(lang) + '"' : "") + "><code>" + escapeHtml(buf.join("\n")) + "</code></pre>");
        continue;
      }

      // ATX heading
      var hm = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
      if (hm) {
        var level = Math.min(6, hm[1].length);
        out.push("<h" + level + (level === 1 ? ' class="md-title"' : "") + ">" + inline(hm[2]) + "</h" + level + ">");
        i++;
        continue;
      }

      // Horizontal rule
      if (/^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
        out.push("<hr>");
        i++;
        continue;
      }

      // Table
      if (line.indexOf("|") !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        var head = splitTableRow(line);
        var aligns = splitTableRow(lines[i + 1]).map(function (c) {
          var l = c.startsWith(":"), r = c.endsWith(":");
          return l && r ? "center" : (r ? "right" : (l ? "left" : ""));
        });
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].indexOf("|") !== -1) {
          rows.push(splitTableRow(lines[i])); i++;
        }
        var t = ['<div class="md-table-wrap"><table class="md-table"><thead><tr>'];
        head.forEach(function (c, idx) { t.push('<th' + (aligns[idx] ? ' style="text-align:' + aligns[idx] + '"' : "") + ">" + inline(c) + "</th>"); });
        t.push("</tr></thead><tbody>");
        rows.forEach(function (row) {
          t.push("<tr>");
          for (var j = 0; j < head.length; j++) t.push("<td" + (aligns[j] ? ' style="text-align:' + aligns[j] + '"' : "") + ">" + inline(row[j] == null ? "" : row[j]) + "</td>");
          t.push("</tr>");
        });
        t.push("</tbody></table></div>");
        out.push(t.join(""));
        continue;
      }

      // Blockquote (supports multi-line and nested basic formatting)
      if (/^\s{0,3}>\s?/.test(line)) {
        var q = [];
        while (i < lines.length && /^\s{0,3}>\s?/.test(lines[i])) {
          q.push(lines[i].replace(/^\s{0,3}>\s?/, "")); i++;
        }
        out.push('<blockquote class="md-quote">' + render(q.join("\n")) + "</blockquote>");
        continue;
      }

      // Unordered list
      if (/^\s{0,3}[-*+]\s+/.test(line)) {
        var list = [];
        while (i < lines.length && /^\s{0,3}[-*+]\s+/.test(lines[i])) {
          list.push("<li>" + inline(lines[i].replace(/^\s{0,3}[-*+]\s+/, "")) + "</li>");
          i++;
        }
        out.push('<ul class="md-list">' + list.join("") + "</ul>");
        continue;
      }

      // Ordered list
      if (/^\s{0,3}\d+[.)]\s+/.test(line)) {
        var olist = [];
        while (i < lines.length && /^\s{0,3}\d+[.)]\s+/.test(lines[i])) {
          olist.push("<li>" + inline(lines[i].replace(/^\s{0,3}\d+[.)]\s+/, "")) + "</li>");
          i++;
        }
        out.push('<ol class="md-list md-ol">' + olist.join("") + "</ol>");
        continue;
      }

      // Paragraph: collect until a blank line or obvious block boundary.
      var para = [line.trim()];
      i++;
      while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|>\s?|[-*+]\s+|\d+[.)]\s+|\s{0,3}([-*_])(?:\s*\1){2,}\s*$)/.test(lines[i])) {
        // A table starting here should break the paragraph.
        if (lines[i].indexOf("|") !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) break;
        para.push(lines[i].trim()); i++;
      }
      out.push("<p>" + inline(para.join("<br>")) + "</p>");
    }
    return out.join("\n");
  }

  window.TZMarkdown = { render: render, escapeHtml: escapeHtml, inline: inline };

  // Lightweight inline markup for assistant replies and chat bubbles.
  window.TZMarkdown.chat = function (text) {
    return escapeHtml(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\n/g, "<br>");
  };
})();
