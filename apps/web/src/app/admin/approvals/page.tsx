import { redirect } from 'next/navigation';

export default function AdminApprovalsPage() {
  redirect('/admin/teachers?view=pending');
}
