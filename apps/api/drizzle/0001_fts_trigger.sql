-- Полнотекстовый поиск по заголовку (вес A) и описанию (вес B), конфигурация russian.
CREATE OR REPLACE FUNCTION listings_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW.search_vector :=
    setweight(to_tsvector('russian', coalesce(NEW.title, '')), 'A') ||
    setweight(to_tsvector('russian', coalesce(NEW.description, '')), 'B');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER listings_search_vector_trg
BEFORE INSERT OR UPDATE OF title, description ON listings
FOR EACH ROW EXECUTE FUNCTION listings_search_vector_update();
--> statement-breakpoint
-- Ограничения целостности, которые Drizzle не выражает декларативно
ALTER TABLE listings ADD CONSTRAINT listings_status_chk
  CHECK (status IN ('draft','pending','published','rejected','archived'));
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_role_chk CHECK (role IN ('user','admin'));
--> statement-breakpoint
ALTER TABLE users ADD CONSTRAINT users_status_chk CHECK (status IN ('active','blocked'));
--> statement-breakpoint
ALTER TABLE listings ADD CONSTRAINT listings_price_chk CHECK (price IS NULL OR price >= 0);
--> statement-breakpoint
ALTER TABLE reports ADD CONSTRAINT reports_status_chk
  CHECK (status IN ('open','resolved','dismissed'));
--> statement-breakpoint
ALTER TABLE categories ADD CONSTRAINT categories_parent_fk
  FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE RESTRICT;
