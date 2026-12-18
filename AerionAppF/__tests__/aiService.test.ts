import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_AI_BACKEND_URL,
  getAiBackendBaseUrl,
  setAiBackendBaseUrl,
} from '../src/config/aiBackendConfig';
import {askFaqChatbot, startVoiceSession} from '../src/services/aiService';

describe('Aerion AI & Voice service client', () => {
  const originalFetch = global.fetch;

  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test('persists custom AI backend URL and validates scheme', async () => {
    expect(await getAiBackendBaseUrl()).toBe(DEFAULT_AI_BACKEND_URL);
    await expect(setAiBackendBaseUrl('not-a-url')).rejects.toThrow(/http/i);

    const saved = await setAiBackendBaseUrl('http://192.168.1.42:8020/');
    expect(saved).toBe('http://192.168.1.42:8020');
    expect(await getAiBackendBaseUrl()).toBe('http://192.168.1.42:8020');
  });

  test('rejects invalid patient ID before calling backend', async () => {
    await expect(
      askFaqChatbot({patientId: '12345', question: 'What is asthma?'}),
    ).rejects.toThrow(/6-digit/i);

    await expect(startVoiceSession({patientId: 'abc123'})).rejects.toThrow(
      /6-digit/i,
    );
  });

  test('sends patient_id and question to /chat and returns grounded answer', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        answer: 'Asthma is a chronic lung disease.',
        patient_id: '123456',
        tool_calls: 1,
        answer_status: 'answered',
        analytics_logged: true,
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const res = await askFaqChatbot({
      patientId: '123456',
      question: 'What is asthma?',
    });
    expect(res.answer).toContain('Asthma');
    expect(res.patient_id).toBe('123456');
    expect(fetchMock).toHaveBeenCalledWith(
      `${DEFAULT_AI_BACKEND_URL}/chat`,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          patient_id: '123456',
          question: 'What is asthma?',
          log_questions: true,
        }),
      }),
    );
  });
});
