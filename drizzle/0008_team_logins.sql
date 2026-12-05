-- Leads only logins for Trust and Allen. Temporary passwords: they must choose their own at first sign-in.
INSERT INTO "users" ("name", "email", "password_hash", "role", "must_change_password") VALUES ('Trust', 'trustmsindo63@gmail.com', '$2b$10$jUfqnNrOFiWaEx5ELkbtG.e4Ag3KlTARBWXNFoQGEpg0FuGvGnB.i', 'leads', true) ON CONFLICT ("email") DO NOTHING;
--> statement-breakpoint
INSERT INTO "users" ("name", "email", "password_hash", "role", "must_change_password") VALUES ('Allen Mapwanya', 'earlmapwanya@gmail.com', '$2b$10$imRvQm.v408R.Wq2BGV5EOlwrhqNdS/uBhsB.hLq5aJdPj91b/3LG', 'leads', true) ON CONFLICT ("email") DO NOTHING;
