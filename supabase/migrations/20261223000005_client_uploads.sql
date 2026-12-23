-- Clients can upload their own files (brand guidelines, logos, documents).
-- Their uploads are always visible to them, marked uploaded_by_client, and
-- they can delete only what they uploaded themselves.

alter table public.client_files add column uploaded_by_client boolean not null default false;

create policy "files: clients upload their own"
  on public.client_files for insert to authenticated
  with check (
    public.my_role() = 'client'
    and public.is_client_member(client_id)
    and uploaded_by = auth.uid()
    and uploaded_by_client
    and visible_to_client
    and category in ('brand', 'report', 'contract', 'other')
  );

create policy "files: clients delete their own uploads"
  on public.client_files for delete to authenticated
  using (
    public.my_role() = 'client'
    and public.is_client_member(client_id)
    and uploaded_by = auth.uid()
    and uploaded_by_client
  );
