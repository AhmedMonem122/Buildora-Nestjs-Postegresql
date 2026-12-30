-- The original products_name_trimmed guard double-escaped its whitespace set
-- (E' \\t\\n\\r\\f'), so btrim also stripped the letters t, n, r and f.
-- Product names ending in those letters (for example "...Helmet") were rejected.
-- Recreate the guard with the intended whitespace-only character set.
ALTER TABLE "products" DROP CONSTRAINT "products_name_trimmed";

ALTER TABLE "products"
  ADD CONSTRAINT "products_name_trimmed"
    CHECK ("name" = btrim("name", E' \t\n\r\f' || chr(11)));
