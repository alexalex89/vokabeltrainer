import { LessonAdmin } from "@/components/admin/lesson-admin";

export default async function LessonAdminPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LessonAdmin lessonId={id} />;
}
