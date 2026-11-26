-- =====================================================================
-- Renewfy CRM — PostgreSQL schema (reference)
--
-- You do NOT need to run this file. The CRM creates and upgrades all of
-- these tables automatically the first time it starts (src/db.js).
-- It is here so your developer can see the exact structure, or create
-- the tables by hand if your hosting requires it:
--     psql "$DATABASE_URL" -f database/schema.sql
--
-- Timestamps are stored as ISO-8601 UTC text, e.g. 2026-11-25T05:30:00.000Z
-- Money is in rupees (REAL). Booleans are INTEGER 0/1.
-- =====================================================================

-- PostgreSQL database dump

-- Name: activities; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.activities (
    id integer NOT NULL,
    lead_id integer NOT NULL,
    user_id integer,
    type text NOT NULL,
    status text,
    note text,
    meta text,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL
);

-- Name: activities_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.activities_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: activities_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.activities_id_seq OWNED BY public.activities.id;

-- Name: attendance; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.attendance (
    id integer NOT NULL,
    user_id integer NOT NULL,
    type text NOT NULL,
    reason text,
    remark text,
    at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL,
    ip text,
    device text
);

-- Name: attendance_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.attendance_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: attendance_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.attendance_id_seq OWNED BY public.attendance.id;

-- Name: calls; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.calls (
    id integer NOT NULL,
    lead_id integer,
    user_id integer,
    direction text DEFAULT 'outbound'::text NOT NULL,
    customer_number text,
    agent_number text,
    status text,
    duration integer DEFAULT 0,
    recording_url text,
    provider_call_id text,
    source text DEFAULT 'crm'::text NOT NULL,
    raw text,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL
);

-- Name: calls_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.calls_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: calls_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.calls_id_seq OWNED BY public.calls.id;

-- Name: followups; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.followups (
    id integer NOT NULL,
    lead_id integer NOT NULL,
    user_id integer,
    due_at text NOT NULL,
    note text,
    auto integer DEFAULT 0 NOT NULL,
    done integer DEFAULT 0 NOT NULL,
    done_at text,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL
);

-- Name: followups_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.followups_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: followups_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.followups_id_seq OWNED BY public.followups.id;

-- Name: leads; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.leads (
    id integer NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    phone text NOT NULL,
    phone_key text NOT NULL,
    alt_phone text,
    email text,
    city text,
    source text,
    product text,
    budget text,
    status text DEFAULT 'new'::text NOT NULL,
    priority text DEFAULT 'normal'::text NOT NULL,
    assigned_to integer,
    next_followup_at text,
    followup_note text,
    attempts integer DEFAULT 0 NOT NULL,
    total_calls integer DEFAULT 0 NOT NULL,
    last_contacted_at text,
    last_call_status text,
    notes text,
    created_by integer,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL,
    updated_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL,
    company text,
    state text,
    campaign text,
    premium integer DEFAULT 0 NOT NULL,
    premium_at text,
    getgabs_status text,
    status_changed_at text,
    owner_since text
);

-- Name: leads_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.leads_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: leads_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.leads_id_seq OWNED BY public.leads.id;

-- Name: media; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.media (
    id integer NOT NULL,
    product_id integer NOT NULL,
    token text NOT NULL,
    kind text DEFAULT 'image'::text NOT NULL,
    mime text,
    name text,
    size integer DEFAULT 0,
    data bytea,
    sort integer DEFAULT 0 NOT NULL,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL
);

-- Name: media_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.media_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: media_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.media_id_seq OWNED BY public.media.id;

-- Name: products; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.products (
    id integer NOT NULL,
    category text DEFAULT 'Windows'::text NOT NULL,
    name text NOT NULL,
    model text,
    price real NOT NULL,
    mrp real,
    processor text NOT NULL,
    ram text NOT NULL,
    ssd text NOT NULL,
    screen text,
    graphics text,
    condition_grade text,
    warranty text,
    stock integer,
    description text,
    video_links text,
    active integer DEFAULT 1 NOT NULL,
    created_by integer,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL,
    updated_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL
);

-- Name: products_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.products_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: products_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.products_id_seq OWNED BY public.products.id;

-- Name: sales; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.sales (
    id integer NOT NULL,
    lead_id integer,
    user_id integer,
    product_id integer,
    product_name text,
    category text,
    quantity integer DEFAULT 1 NOT NULL,
    amount real NOT NULL,
    payment_mode text,
    payment_status text DEFAULT 'paid'::text NOT NULL,
    invoice_no text,
    serial_no text,
    notes text,
    sold_at text NOT NULL,
    created_by integer,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL
);

-- Name: sales_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.sales_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: sales_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.sales_id_seq OWNED BY public.sales.id;

-- Name: settings; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.settings (
    key text NOT NULL,
    value text NOT NULL
);

-- Name: shares; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.shares (
    id integer NOT NULL,
    token text NOT NULL,
    lead_id integer,
    user_id integer,
    product_ids text NOT NULL,
    message text,
    views integer DEFAULT 0 NOT NULL,
    last_viewed_at text,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL
);

-- Name: shares_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.shares_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: shares_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.shares_id_seq OWNED BY public.shares.id;

-- Name: users; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.users (
    id integer NOT NULL,
    name text NOT NULL,
    username text NOT NULL,
    password_hash text NOT NULL,
    role text DEFAULT 'agent'::text NOT NULL,
    phone text,
    active integer DEFAULT 1 NOT NULL,
    must_change_password integer DEFAULT 0 NOT NULL,
    last_assigned_at text,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL,
    last_login_at text,
    presence text DEFAULT 'offline'::text NOT NULL,
    presence_reason text,
    presence_since text,
    last_seen_at text
);

-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;

-- Name: webhook_logs; Type: TABLE; Schema: public; Owner: -

CREATE TABLE public.webhook_logs (
    id integer NOT NULL,
    method text,
    body text,
    result text,
    created_at text DEFAULT to_char((now() AT TIME ZONE 'UTC'::text), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'::text) NOT NULL,
    source text DEFAULT 'kommuno'::text NOT NULL
);

-- Name: webhook_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -

CREATE SEQUENCE public.webhook_logs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

-- Name: webhook_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -

ALTER SEQUENCE public.webhook_logs_id_seq OWNED BY public.webhook_logs.id;

-- Name: activities id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.activities ALTER COLUMN id SET DEFAULT nextval('public.activities_id_seq'::regclass);

-- Name: attendance id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.attendance ALTER COLUMN id SET DEFAULT nextval('public.attendance_id_seq'::regclass);

-- Name: calls id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.calls ALTER COLUMN id SET DEFAULT nextval('public.calls_id_seq'::regclass);

-- Name: followups id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.followups ALTER COLUMN id SET DEFAULT nextval('public.followups_id_seq'::regclass);

-- Name: leads id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.leads ALTER COLUMN id SET DEFAULT nextval('public.leads_id_seq'::regclass);

-- Name: media id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.media ALTER COLUMN id SET DEFAULT nextval('public.media_id_seq'::regclass);

-- Name: products id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq'::regclass);

-- Name: sales id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.sales ALTER COLUMN id SET DEFAULT nextval('public.sales_id_seq'::regclass);

-- Name: shares id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.shares ALTER COLUMN id SET DEFAULT nextval('public.shares_id_seq'::regclass);

-- Name: users id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);

-- Name: webhook_logs id; Type: DEFAULT; Schema: public; Owner: -

ALTER TABLE ONLY public.webhook_logs ALTER COLUMN id SET DEFAULT nextval('public.webhook_logs_id_seq'::regclass);

-- Name: activities activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_pkey PRIMARY KEY (id);

-- Name: attendance attendance_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_pkey PRIMARY KEY (id);

-- Name: calls calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.calls
    ADD CONSTRAINT calls_pkey PRIMARY KEY (id);

-- Name: followups followups_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.followups
    ADD CONSTRAINT followups_pkey PRIMARY KEY (id);

-- Name: leads leads_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_pkey PRIMARY KEY (id);

-- Name: media media_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.media
    ADD CONSTRAINT media_pkey PRIMARY KEY (id);

-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);

-- Name: sales sales_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_pkey PRIMARY KEY (id);

-- Name: settings settings_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.settings
    ADD CONSTRAINT settings_pkey PRIMARY KEY (key);

-- Name: shares shares_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.shares
    ADD CONSTRAINT shares_pkey PRIMARY KEY (id);

-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

-- Name: webhook_logs webhook_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.webhook_logs
    ADD CONSTRAINT webhook_logs_pkey PRIMARY KEY (id);

-- Name: idx_act_created; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_act_created ON public.activities USING btree (created_at);

-- Name: idx_act_lead; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_act_lead ON public.activities USING btree (lead_id);

-- Name: idx_att_at; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_att_at ON public.attendance USING btree (at);

-- Name: idx_att_user_at; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_att_user_at ON public.attendance USING btree (user_id, at);

-- Name: idx_calls_created; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_calls_created ON public.calls USING btree (created_at);

-- Name: idx_calls_customer; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_calls_customer ON public.calls USING btree (customer_number);

-- Name: idx_calls_lead; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_calls_lead ON public.calls USING btree (lead_id);

-- Name: idx_calls_provider; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_calls_provider ON public.calls USING btree (provider_call_id);

-- Name: idx_fu_due; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_fu_due ON public.followups USING btree (done, due_at);

-- Name: idx_fu_lead; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_fu_lead ON public.followups USING btree (lead_id);

-- Name: idx_leads_assigned; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_assigned ON public.leads USING btree (assigned_to);

-- Name: idx_leads_created; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_created ON public.leads USING btree (created_at);

-- Name: idx_leads_followup; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_followup ON public.leads USING btree (next_followup_at);

-- Name: idx_leads_phone_key; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_phone_key ON public.leads USING btree (phone_key);

-- Name: idx_leads_premium; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_premium ON public.leads USING btree (premium);

-- Name: idx_leads_state; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_state ON public.leads USING btree (state);

-- Name: idx_leads_status; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_status ON public.leads USING btree (status);

-- Name: idx_leads_updated; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_leads_updated ON public.leads USING btree (updated_at);

-- Name: idx_media_product; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_media_product ON public.media USING btree (product_id);

-- Name: idx_media_token; Type: INDEX; Schema: public; Owner: -

CREATE UNIQUE INDEX idx_media_token ON public.media USING btree (token);

-- Name: idx_products_category; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_products_category ON public.products USING btree (category);

-- Name: idx_sales_lead; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_sales_lead ON public.sales USING btree (lead_id);

-- Name: idx_sales_sold; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_sales_sold ON public.sales USING btree (sold_at);

-- Name: idx_sales_user; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_sales_user ON public.sales USING btree (user_id);

-- Name: idx_shares_lead; Type: INDEX; Schema: public; Owner: -

CREATE INDEX idx_shares_lead ON public.shares USING btree (lead_id);

-- Name: idx_shares_token; Type: INDEX; Schema: public; Owner: -

CREATE UNIQUE INDEX idx_shares_token ON public.shares USING btree (token);

-- Name: idx_users_username; Type: INDEX; Schema: public; Owner: -

CREATE UNIQUE INDEX idx_users_username ON public.users USING btree (lower(username));

-- Name: activities activities_lead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;

-- Name: activities activities_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: attendance attendance_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.attendance
    ADD CONSTRAINT attendance_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

-- Name: calls calls_lead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.calls
    ADD CONSTRAINT calls_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE SET NULL;

-- Name: calls calls_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.calls
    ADD CONSTRAINT calls_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: followups followups_lead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.followups
    ADD CONSTRAINT followups_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;

-- Name: followups followups_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.followups
    ADD CONSTRAINT followups_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: leads leads_assigned_to_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: leads leads_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.leads
    ADD CONSTRAINT leads_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: media media_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.media
    ADD CONSTRAINT media_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

-- Name: products products_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: sales sales_created_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: sales sales_lead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE SET NULL;

-- Name: sales sales_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;

-- Name: sales sales_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.sales
    ADD CONSTRAINT sales_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- Name: shares shares_lead_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.shares
    ADD CONSTRAINT shares_lead_id_fkey FOREIGN KEY (lead_id) REFERENCES public.leads(id) ON DELETE CASCADE;

-- Name: shares shares_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -

ALTER TABLE ONLY public.shares
    ADD CONSTRAINT shares_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;

-- PostgreSQL database dump complete

