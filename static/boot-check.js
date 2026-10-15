/* اسکریپت کلاسیک (نه ماژول): حتی با file:// اجرا می‌شود و به‌جای صفحه‌ی سفید، دلیل را می‌گوید. */
(function () {
  var root = document.getElementById("root");
  if (!root) return;
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function show(title, lines, steps) {
    var box = el("div", "panel"); box.style.cssText = "max-width:640px;margin:8vh auto;direction:ltr;text-align:left";
    box.appendChild(el("h2", "", title));
    lines.forEach(function (l) { var p = el("p", "muted", l); p.style.margin = "10px 0"; box.appendChild(p); });
    if (steps) { var pre = el("pre", "", steps.join("\n")); pre.style.cssText = "background:rgba(0,0,0,.25);padding:14px;border-radius:12px;overflow:auto;white-space:pre-wrap"; box.appendChild(pre); }
    root.replaceChildren ? root.replaceChildren(box) : (root.innerHTML = "", root.appendChild(box));
    window.__ELYSIUM_BLOCKED = true;
  }
  if (location.protocol === "file:") {
    show("Elysium can't be opened by double-clicking index.html",
      ["این صفحه با دابل‌کلیک باز نمی‌شود: Elysium یک برنامه‌ی وب است و به سرور خودش نیاز دارد (مرورگر اجازه‌ی اجرای ماژول‌ها از file:// را نمی‌دهد).",
       "Elysium is a web app: browsers block ES modules on file://, and the app needs its own server."],
      ["Windows:      double-click  start.bat", "macOS/Linux:  ./start.sh", "Manual:       python manage.py init && python manage.py run", "", "Then open:  http://localhost:5000"]);
  } else if (!("noModule" in HTMLScriptElement.prototype)) {
    show("Browser too old", ["مرورگر شما قدیمی است. لطفاً Chrome، Edge، Firefox یا Safari جدید استفاده کنید.", "Please use a current Chrome, Edge, Firefox or Safari."]);
  }
})();
