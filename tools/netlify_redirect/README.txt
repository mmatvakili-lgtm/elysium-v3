Netlify (and GitHub Pages) can only host static files; Elysium needs a Python server.
If your OLD Netlify site should keep working as a doorway, replace the files of the OLD repository
(the one Netlify builds) with the two files in this folder, after editing YOUR-SITE below:

  _redirects     sends every path to the new server (permanent redirect)
  index.html     fallback page for browsers that ignore redirects

Do this ONLY when the new site is live on PythonAnywhere (otherwise the old site stops working).
Netlify rebuilds automatically on push. To undo: restore the old files from git history.
