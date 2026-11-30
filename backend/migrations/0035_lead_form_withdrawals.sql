CREATE TABLE lead_form_withdrawals (
 form_key TEXT NOT NULL,
 version INTEGER NOT NULL,
 PRIMARY KEY(form_key,version),
 FOREIGN KEY(form_key,version) REFERENCES lead_form_versions(form_key,version)
) STRICT;
