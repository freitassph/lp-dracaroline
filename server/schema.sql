CREATE TABLE IF NOT EXISTS entradas (dia TEXT NOT NULL, campanha TEXT NOT NULL CHECK(campanha IN ('p01','p02')), total INTEGER NOT NULL CHECK(total>0), PRIMARY KEY (dia,campanha)) WITHOUT ROWID;
