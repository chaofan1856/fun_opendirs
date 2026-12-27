-- Ad slots can be edited in the admin: name, description, price, on/off, and the "advertise here" card shown when nothing is booked.
ALTER TABLE "AdPlacement" ADD COLUMN "label" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "AdPlacement" ADD COLUMN "note" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "AdPlacement" ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "AdPlacement" ADD COLUMN "showEmpty" BOOLEAN NOT NULL DEFAULT true;

-- Three card slots next to the site-wide sponsor bar: website lists, website pages, themed lists.
INSERT INTO "AdPlacement" ("key", "name", "kind", "maxSlots", "priceNote")
SELECT v.key, v.name, 'CARD'::"AdKind", 1,
  '{"en":"Price on request","zh":"价格请咨询","es":"Precio a consultar","hi":"कीमत के लिए पूछें","ar":"السعر عند الطلب","fr":"Prix sur demande","bn":"দামের জন্য যোগাযোগ করুন","pt":"Preço sob consulta","ru":"Цена по запросу","id":"Harga sesuai permintaan","ja":"料金はお問い合わせください","ko":"가격 문의","vi":"Liên hệ để biết giá"}'::jsonb
FROM (VALUES ('browse_top', 'Website lists'), ('site_detail', 'Website pages'), ('list_top', 'Themed lists')) AS v(key, name)
ON CONFLICT ("key") DO NOTHING;
