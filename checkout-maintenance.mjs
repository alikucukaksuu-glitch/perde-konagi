// Only the merchant can enter the sandbox from the store's checkout during maintenance.
export async function maintenanceCheckoutMode(client) {
  const {data:maintenance,error}=await client.from('site_maintenance').select('enabled').eq('id',1).single();
  if (error || typeof maintenance?.enabled!=='boolean') throw Error('Mağaza durumu doğrulanamadı.');
  if (!maintenance.enabled) return 'open';
  const {data:auth}=await client.auth.getUser();
  if (!auth?.user) return 'maintenance';
  const {data:access,error:accessError}=await client.from('admin_access').select('role').eq('user_id',auth.user.id).maybeSingle();
  return !accessError && access?.role==='owner' ? 'owner' : 'maintenance';
}
