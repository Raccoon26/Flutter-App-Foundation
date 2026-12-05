CREATE TABLE IF NOT EXISTS support_tickets(id TEXT PRIMARY KEY,member TEXT NOT NULL REFERENCES members ON DELETE CASCADE,subject TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS support_ticket_member ON support_tickets(member,created);
CREATE TABLE IF NOT EXISTS support_messages(id INTEGER PRIMARY KEY,ticket TEXT NOT NULL REFERENCES support_tickets ON DELETE CASCADE,actor TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS support_message_ticket ON support_messages(ticket,id);
CREATE TABLE IF NOT EXISTS faq(id TEXT PRIMARY KEY,question TEXT NOT NULL,answer TEXT NOT NULL,published INTEGER NOT NULL);
