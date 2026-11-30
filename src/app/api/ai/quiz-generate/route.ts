import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { generateEducationalQuiz } from '@/lib/ai-engine';

const supportedSubjects = new Set([
  'Computer Science',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Sindh Studies',
  'General Academic',
]);

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Please sign in to generate a quiz.' }, { status: 401 });
    }

    const body = await req.json();
    const { subject, difficulty, numQuestions } = body;

    if (typeof subject !== 'string' || !supportedSubjects.has(subject)) {
      return NextResponse.json({ error: 'Choose a supported subject area.' }, { status: 400 });
    }
    if (!['beginner', 'intermediate', 'advanced'].includes(difficulty)) {
      return NextResponse.json({ error: 'Choose a valid difficulty level.' }, { status: 400 });
    }
    if (![20, 35, 50].includes(numQuestions)) {
      return NextResponse.json({ error: 'Choose 20, 35, or 50 questions.' }, { status: 400 });
    }

    const previousQuizzes = await prisma.aiLogs.findMany({
      where: { userId: session.user.id, type: 'quiz' },
      select: { metadata: true },
    });
    const excludedQuestions = previousQuizzes.flatMap(({ metadata }) => {
      if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return [];
      const entry = metadata as { questions?: unknown };
      return Array.isArray(entry.questions)
        ? entry.questions.filter((question): question is string => typeof question === 'string')
        : [];
    });

    const quiz = await generateEducationalQuiz({
      subject,
      difficulty,
      numQuestions,
      excludedQuestions,
    });

    await prisma.aiLogs.create({
      data: {
        type: 'quiz',
        latency: Date.now() - startedAt,
        userId: session.user.id,
        metadata: {
          subject,
          questions: quiz.questions.map((question) => question.question),
        },
      },
    });

    return NextResponse.json({ quiz });
  } catch (error) {
    console.error('[QuizGenerate API] Error:', error);
    return NextResponse.json(
      { error: 'Failed to generate quiz', details: String(error) },
      { status: 500 }
    );
  }
}
