/* VA Loan Star — blog renderer (no build step, no external services).
 * Reads blog/posts.json — a single file that John edits through the Decap CMS
 * dashboard at /admin/ (posts + images are committed to the GitHub repo).
 */
(function () {
  "use strict";

  // ---- tiny, safe Markdown -> HTML ---------------------------------------
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function inline(s) {
    s = esc(s);
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1" class="img-fluid rounded my-3">');
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>');
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
    s = s.replace(/(^|[^_])_([^_\n]+)_/g, "$1<em>$2</em>");
    return s;
  }
  function mdToHtml(md) {
    var lines = String(md == null ? "" : md).replace(/\r\n/g, "\n").split("\n");
    var html = [], i = 0;
    function list(tag, items) { html.push("<" + tag + ">" + items.map(function (x) { return "<li>" + inline(x) + "</li>"; }).join("") + "</" + tag + ">"); }
    while (i < lines.length) {
      var line = lines[i];
      if (/^\s*$/.test(line)) { i++; continue; }
      var h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) { var l = h[1].length; html.push("<h" + l + ">" + inline(h[2].trim()) + "</h" + l + ">"); i++; continue; }
      if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { html.push("<hr>"); i++; continue; }
      if (/^\s*>\s?/.test(line)) { var q = []; while (i < lines.length && /^\s*>\s?/.test(lines[i])) { q.push(lines[i].replace(/^\s*>\s?/, "")); i++; } html.push("<blockquote>" + inline(q.join(" ")) + "</blockquote>"); continue; }
      if (/^\s*[-*+]\s+/.test(line)) { var ul = []; while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) { ul.push(lines[i].replace(/^\s*[-*+]\s+/, "")); i++; } list("ul", ul); continue; }
      if (/^\s*\d+\.\s+/.test(line)) { var ol = []; while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { ol.push(lines[i].replace(/^\s*\d+\.\s+/, "")); i++; } list("ol", ol); continue; }
      var para = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,6}\s|>\s?|\s*[-*+]\s|\s*\d+\.\s|\s*(-{3,}|\*{3,})\s*$)/.test(lines[i])) { para.push(lines[i]); i++; }
      html.push("<p>" + inline(para.join(" ")) + "</p>");
    }
    return html.join("\n");
  }

  function fmtDate(iso) { var d = new Date(String(iso).slice(0, 10) + "T00:00:00"); if (isNaN(d)) return iso; return d.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }); }
  function byDateDesc(a, b) { return (a.date < b.date ? 1 : a.date > b.date ? -1 : 0); }
  function slugify(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "post"; }
  function img(src, base) { if (!src) return ""; return (/^(https?:)?\//.test(src)) ? src : (base + src); } // http/root-absolute as-is, else relative to page

  function loadPosts(jsonUrl) {
    return fetch(jsonUrl).then(function (r) { return r.json(); }).then(function (data) {
      var posts = (data && data.posts) || data || [];
      posts.forEach(function (p) { if (!p.slug) p.slug = slugify(p.title); });
      return posts.filter(function (p) { return p.title; }).sort(byDateDesc);
    });
  }

  // ---- index page --------------------------------------------------------
  window.renderBlogIndex = function (opts) {
    var mount = document.querySelector(opts.mount), base = opts.base || "";
    loadPosts(opts.jsonUrl).then(function (posts) {
      mount.innerHTML = posts.map(function (p) {
        var cover = p.image ? '<img src="' + img(p.image, base) + '" alt="' + esc(p.title) + '" class="card-img-top">' : '<div class="blog-card-img-fallback"></div>';
        return '<div class="col-md-6 col-lg-4 mb-4">' +
          '<a class="card h-100 blog-card text-decoration-none" href="' + base + 'blog/post.html?slug=' + encodeURIComponent(p.slug) + '">' + cover +
          '<div class="card-body d-flex flex-column"><div class="blog-meta mb-2"><span class="blog-cat">' + esc(p.category || "Article") + '</span><span class="blog-date">' + fmtDate(p.date) + '</span></div>' +
          '<h3 class="h5 font-bold mb-2">' + esc(p.title) + '</h3><p class="blog-excerpt mb-3">' + esc(p.excerpt || "") + '</p>' +
          '<span class="blog-readmore mt-auto">Read more &rarr;</span></div></a></div>';
      }).join("");
    }).catch(function (e) { mount.innerHTML = '<div class="col"><p>Sorry, the blog could not load. (' + e + ')</p></div>'; });
  };

  // ---- single post page --------------------------------------------------
  window.renderBlogPost = function (opts) {
    var mount = document.querySelector(opts.mount), base = opts.base || "";
    var slug = new URLSearchParams(location.search).get("slug") || "";
    loadPosts(opts.jsonUrl).then(function (posts) {
      var post = posts.filter(function (p) { return p.slug === slug; })[0];
      if (!post) { mount.innerHTML = "<h1>Post not found</h1><p><a href='" + base + "blog.html'>&larr; Back to the blog</a></p>"; return; }
      document.title = post.title + " | VA Loan Star";
      mount.innerHTML =
        '<div class="blog-meta mb-2"><span class="blog-cat">' + esc(post.category || "Article") + '</span><span class="blog-date">' + fmtDate(post.date) + '</span></div>' +
        '<h1 class="mb-2">' + esc(post.title) + '</h1><p class="text-muted mb-4">By ' + esc(post.author || "John Allen") + '</p>' +
        (post.image ? '<img src="' + img(post.image, base) + '" alt="' + esc(post.title) + '" class="img-fluid rounded mb-4">' : '') +
        '<div class="blog-body">' + mdToHtml(post.body) + '</div><hr class="my-5">' +
        '<p><a class="btn btn-primary" href="' + base + 'contact-us.html">Talk with John Allen &rarr;</a> <a class="btn btn-outline-primary ml-2" href="' + base + 'blog.html">&larr; More articles</a></p>';
    }).catch(function (e) { mount.innerHTML = "<h1>Could not load this post</h1><p>" + e + "</p>"; });
  };
})();
