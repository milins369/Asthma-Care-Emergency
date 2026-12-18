import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  ArrowLeft,
  ArrowUp,
  MoreHorizontal,
  Server,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  User,
  X,
} from 'lucide-react-native';
import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {AmbientCanvasBackground} from '../components/AmbientCanvasBackground';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {ChatbotIcon} from '../components/ChatbotIcon';
import {
  CustomBottomBar,
  type BottomTabKey,
} from '../components/CustomBottomBar';
import {AnimatedPopupModal} from '../components/TransitionModal';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../components/TransitionStage';
import {
  DEFAULT_AI_BACKEND_URL,
  getAiBackendBaseUrl,
  setAiBackendBaseUrl,
} from '../config/aiBackendConfig';
import {useApp} from '../context/AppContext';
import type {RootStackParamList} from '../navigation/types';
import {askFaqChatbot} from '../services/aiService';
import {
  COLORS,
  FONT_FAMILIES,
  RADII,
  SHADOWS,
  SPACING,
  TYPOGRAPHY,
  smoothFadeIn,
} from '../theme/theme';
import {generateId, resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'FaqChat'>;

interface ChatMessage {
  id: string;
  role: 'user' | 'bot';
  text: string;
  isError?: boolean;
  feedback?: 'up' | 'down' | null;
}

const SUGGESTED_QUESTIONS: readonly string[] = [
  'What is asthma?',
  'How do inhalers work?',
  'What are common asthma triggers?',
  'What are the symptoms of asthma?',
  'How common is asthma?',
];

export function FaqChatScreen({navigation}: Props) {
  const {patient, session} = useApp();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const {stageStyle, isTransitioning, triggerExitThen} = useScreenTransition();

  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';
  const patientName = resolveFirstName(patient) || 'Patient';

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [menuVisible, setMenuVisible] = useState(false);
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(DEFAULT_AI_BACKEND_URL);
  const [serverUrlError, setServerUrlError] = useState<string | null>(null);

  useEffect(() => {
    getAiBackendBaseUrl()
      .then(setServerUrlDraft)
      .catch(() => {});
  }, []);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({animated: true});
    }, 80);
  }, []);

  useEffect(() => {
    if (messages.length > 0 || sending) {
      scrollToBottom();
    }
  }, [messages.length, sending, scrollToBottom]);

  const handleSend = useCallback(
    async (rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question || sending) {
        return;
      }

      const userMsg: ChatMessage = {
        id: generateId('q'),
        role: 'user',
        text: question,
      };
      setMessages(prev => [...prev, userMsg]);
      setInputText('');
      setSending(true);

      try {
        const res = await askFaqChatbot({
          patientId: patientUid,
          question,
          logQuestions: true,
        });
        const botMsg: ChatMessage = {
          id: generateId('a'),
          role: 'bot',
          text: res.answer,
          feedback: null,
        };
        setMessages(prev => [...prev, botMsg]);
      } catch (err) {
        const botMsg: ChatMessage = {
          id: generateId('err'),
          role: 'bot',
          text:
            err instanceof Error
              ? err.message
              : 'Could not reach the Aerion FAQ assistant. Please try again.',
          isError: true,
          feedback: null,
        };
        setMessages(prev => [...prev, botMsg]);
      } finally {
        setSending(false);
      }
    },
    [patientUid, sending],
  );

  const handleFeedback = (messageId: string, kind: 'up' | 'down') => {
    setMessages(prev =>
      prev.map(msg =>
        msg.id === messageId
          ? {...msg, feedback: msg.feedback === kind ? null : kind}
          : msg,
      ),
    );
  };

  const handleClearChat = () => {
    setMessages([]);
    setMenuVisible(false);
  };

  const handleOpenServerConfig = async () => {
    setMenuVisible(false);
    const current = await getAiBackendBaseUrl();
    setServerUrlDraft(current);
    setServerUrlError(null);
    setServerModalVisible(true);
  };

  const handleSaveServerUrl = async () => {
    try {
      const saved = await setAiBackendBaseUrl(serverUrlDraft);
      setServerUrlDraft(saved);
      setServerUrlError(null);
      setServerModalVisible(false);
    } catch (err) {
      setServerUrlError(
        err instanceof Error ? err.message : 'Enter a valid server URL.',
      );
    }
  };

  const handleBottomTab = (tab: BottomTabKey) => {
    if (tab === 'Tab4') {
      triggerExitThen(() => navigation.navigate('Home'));
      return;
    }
    if (tab === 'Medications') {
      triggerExitThen(() => navigation.navigate('Medications'));
    } else if (tab === 'Tab2') {
      triggerExitThen(() => {
        navigation.navigate('PlaceholderTab', {
          tabNumber: 2,
          title: 'Respiratory Vitals',
          subtitle:
            'Peak flow readings and daily breathing trends will appear here.',
        });
      });
    } else {
      triggerExitThen(() => {
        navigation.navigate('PlaceholderTab', {
          tabNumber: 3,
          title: 'Trigger Log',
          subtitle:
            'Symptom diary and environmental trigger correlation tools coming soon.',
        });
      });
    }
  };

  const remainingSuggestions = SUGGESTED_QUESTIONS.filter(
    q => !messages.some(m => m.role === 'user' && m.text.toLowerCase() === q.toLowerCase()),
  );
  const chipList =
    remainingSuggestions.length > 0 ? remainingSuggestions : SUGGESTED_QUESTIONS;

  const topPad =
    insets.top > 0
      ? insets.top + 8
      : Platform.OS === 'android'
        ? (StatusBar.currentHeight ?? 24) + 8
        : 16;

  return (
    <View style={styles.root}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle="dark-content"
      />
      <AmbientCanvasBackground />

      <ScreenTransitionStage
        stageStyle={stageStyle}
        isTransitioning={isTransitioning}>
        <KeyboardAvoidingView
          style={[styles.container, {paddingTop: topPad}]}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {/* Rufus-inspired rounded-top sheet */}
          <View style={styles.sheet}>
            {/* Drag handle bar */}
            <View style={styles.grabberWrap}>
              <View style={styles.grabber} />
            </View>

            {/* Compact centered header */}
            <View style={styles.headerRow}>
              <AnimatedPressable
                onPress={() => triggerExitThen(() => navigation.goBack())}
                transitionRole="screen"
                style={styles.headerIconBtn}
                hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                accessibilityRole="button"
                accessibilityLabel="Back">
                <ArrowLeft size={19} color={COLORS.black} strokeWidth={2} />
              </AnimatedPressable>

              <View style={styles.titleCenter}>
                <Text style={styles.headerTitle}>FAQs</Text>
                <Text style={styles.headerBadge}>beta</Text>
              </View>

              <AnimatedPressable
                onPress={() => setMenuVisible(true)}
                transitionRole="popup"
                style={styles.headerIconBtn}
                hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                accessibilityRole="button"
                accessibilityLabel="FAQ chat options"
                testID="faq-options-btn">
                <MoreHorizontal size={20} color={COLORS.black} strokeWidth={2} />
              </AnimatedPressable>
            </View>

            <View style={styles.headerDivider} />

            {/* Conversation thread */}
            <ScrollView
              ref={scrollRef}
              style={styles.thread}
              contentContainerStyle={styles.threadContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              {messages.length === 0 ? (
                <Animated.View entering={smoothFadeIn} style={styles.welcomeBlock}>
                  <View style={styles.botRow}>
                    <View style={styles.avatarWrap}>
                      <ChatbotIcon variant="avatar" size={30} />
                    </View>
                    <View style={styles.botTextCol}>
                      <Text style={styles.answerText}>
                        Hi {patientName}! Ask me any asthma-related doubt — from
                        symptoms and triggers to inhaler guidance — answered from
                        Aerion's approved knowledge base.
                      </Text>
                    </View>
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chipsScroll}
                    style={styles.chipsOuter}>
                    {SUGGESTED_QUESTIONS.map(q => (
                      <TouchableOpacity
                        key={q}
                        activeOpacity={0.75}
                        onPress={() => handleSend(q)}
                        style={styles.suggestionChip}
                        testID={`faq-chip-${q}`}>
                        <Text style={styles.suggestionChipText}>{q}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </Animated.View>
              ) : (
                <>
                  {messages.map(msg => {
                    if (msg.role === 'user') {
                      return (
                        <Animated.View
                          key={msg.id}
                          entering={smoothFadeIn}
                          style={styles.userRow}>
                          <View style={styles.userAvatar}>
                            <User
                              size={15}
                              color={COLORS.black}
                              strokeWidth={2}
                            />
                          </View>
                          <View style={styles.userTextCol}>
                            <Text style={styles.questionText}>{msg.text}</Text>
                          </View>
                        </Animated.View>
                      );
                    }

                    return (
                      <Animated.View
                        key={msg.id}
                        entering={smoothFadeIn}
                        style={styles.botTurnWrap}>
                        <View style={styles.botRow}>
                          <View style={styles.avatarWrap}>
                            <ChatbotIcon variant="avatar" size={30} />
                          </View>
                          <View style={styles.botTextCol}>
                            <Text
                              style={[
                                styles.answerText,
                                msg.isError && styles.errorAnswerText,
                              ]}>
                              {msg.text}
                            </Text>
                          </View>
                        </View>

                        {!msg.isError ? (
                          <View style={styles.feedbackRow}>
                            <TouchableOpacity
                              onPress={() => handleFeedback(msg.id, 'up')}
                              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                              accessibilityLabel="Helpful answer">
                              <ThumbsUp
                                size={16}
                                color={
                                  msg.feedback === 'up'
                                    ? COLORS.black
                                    : COLORS.textMuted
                                }
                                fill={
                                  msg.feedback === 'up'
                                    ? COLORS.primaryAccent
                                    : 'transparent'
                                }
                              />
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => handleFeedback(msg.id, 'down')}
                              hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                              accessibilityLabel="Not helpful">
                              <ThumbsDown
                                size={16}
                                color={
                                  msg.feedback === 'down'
                                    ? COLORS.black
                                    : COLORS.textMuted
                                }
                                fill={
                                  msg.feedback === 'down'
                                    ? COLORS.warmAlert
                                    : 'transparent'
                                }
                              />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <TouchableOpacity
                            onPress={handleOpenServerConfig}
                            style={styles.configRetryPill}>
                            <Server size={13} color={COLORS.black} />
                            <Text style={styles.configRetryText}>
                              Check Server URL
                            </Text>
                          </TouchableOpacity>
                        )}
                      </Animated.View>
                    );
                  })}

                  {sending ? (
                    <View style={styles.botRow}>
                      <View style={styles.avatarWrap}>
                        <ChatbotIcon variant="avatar" size={30} />
                      </View>
                      <View style={styles.loadingRow}>
                        <ActivityIndicator
                          size="small"
                          color={COLORS.black}
                        />
                        <Text style={styles.loadingText}>
                          Searching knowledge base...
                        </Text>
                      </View>
                    </View>
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.chipsScroll}
                      style={styles.chipsAfterAnswer}>
                      {chipList.slice(0, 4).map(q => (
                        <TouchableOpacity
                          key={q}
                          activeOpacity={0.75}
                          onPress={() => handleSend(q)}
                          style={styles.suggestionChip}>
                          <Text style={styles.suggestionChipText}>{q}</Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  )}
                </>
              )}
            </ScrollView>

            {/* Bottom Rufus-style input composer above the floating dock */}
            <View style={styles.composerWrap}>
              <View style={styles.composerBox}>
                <TextInput
                  style={styles.composerInput}
                  placeholder="Ask a follow-up question"
                  placeholderTextColor={COLORS.textMuted}
                  value={inputText}
                  onChangeText={setInputText}
                  onSubmitEditing={() => handleSend(inputText)}
                  returnKeyType="send"
                  editable={!sending}
                  multiline={false}
                  testID="faq-question-input"
                />
                <TouchableOpacity
                  onPress={() => handleSend(inputText)}
                  disabled={sending || !inputText.trim()}
                  style={[
                    styles.sendBtn,
                    inputText.trim() && !sending
                      ? styles.sendBtnActive
                      : styles.sendBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Send question"
                  testID="faq-send-btn">
                  <ArrowUp
                    size={17}
                    color={
                      inputText.trim() && !sending
                        ? COLORS.black
                        : COLORS.textMuted
                    }
                    strokeWidth={2.3}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>

        {/* Floating bottom dock with FAQs active */}
        <CustomBottomBar
          activeTab="Tab4"
          onSelectTab={handleBottomTab}
          caretakers={patient?.caretakers ?? []}
          patientName={patientName}
        />
      </ScreenTransitionStage>

      {/* Options modal */}
      <AnimatedPopupModal
        visible={menuVisible}
        onRequestClose={() => setMenuVisible(false)}
        onBackdropPress={() => setMenuVisible(false)}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>FAQs Options</Text>
            <AnimatedPressable
              onPress={() => setMenuVisible(false)}
              style={styles.modalCloseBtn}>
              <X size={18} color={COLORS.black} />
            </AnimatedPressable>
          </View>
          <TouchableOpacity
            onPress={handleOpenServerConfig}
            style={styles.menuRow}>
            <Server size={18} color={COLORS.black} />
            <Text style={styles.menuRowText}>AI Backend Server URL</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleClearChat}
            style={styles.menuRow}>
            <Trash2 size={18} color={COLORS.black} />
            <Text style={styles.menuRowText}>Clear Conversation</Text>
          </TouchableOpacity>
        </View>
      </AnimatedPopupModal>

      {/* Server URL config modal */}
      <AnimatedPopupModal
        visible={serverModalVisible}
        onRequestClose={() => setServerModalVisible(false)}
        onBackdropPress={() => setServerModalVisible(false)}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>AI Server URL</Text>
            <AnimatedPressable
              onPress={() => setServerModalVisible(false)}
              style={styles.modalCloseBtn}>
              <X size={18} color={COLORS.black} />
            </AnimatedPressable>
          </View>
          <Text style={styles.modalHint}>
            Point to your running `aerion_ai_api.py` server (use{' '}
            {DEFAULT_AI_BACKEND_URL} on Android Emulator, or your PC's Wi-Fi IP
            on a phone).
          </Text>
          <TextInput
            style={styles.urlInput}
            value={serverUrlDraft}
            onChangeText={v => {
              setServerUrlDraft(v);
              setServerUrlError(null);
            }}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="http://192.168.1.10:8020"
            placeholderTextColor={COLORS.textMuted}
          />
          {serverUrlError ? (
            <Text style={styles.urlError}>{serverUrlError}</Text>
          ) : null}
          <TouchableOpacity
            onPress={handleSaveServerUrl}
            style={styles.saveUrlBtn}>
            <Text style={styles.saveUrlBtnText}>Save Server URL</Text>
          </TouchableOpacity>
        </View>
      </AnimatedPopupModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.white,
  },
  container: {
    flex: 1,
  },
  sheet: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingBottom: 102,
    ...SHADOWS.subtle,
  },
  grabberWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
  },
  grabber: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.neutral,
    opacity: 0.7,
  },
  headerRow: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCenter: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 3,
  },
  headerTitle: {
    ...TYPOGRAPHY.cardTitle,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 18,
    color: COLORS.black,
  },
  headerBadge: {
    fontFamily: FONT_FAMILIES.body,
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  headerDivider: {
    height: 1,
    backgroundColor: COLORS.hairline,
  },
  thread: {
    flex: 1,
  },
  threadContent: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.lg,
    gap: SPACING.lg,
  },
  welcomeBlock: {
    gap: SPACING.md,
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  userAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: COLORS.tonalBlueStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  userTextCol: {
    flex: 1,
    justifyContent: 'center',
    minHeight: 30,
  },
  questionText: {
    ...TYPOGRAPHY.body,
    fontFamily: FONT_FAMILIES.body,
    color: COLORS.black,
    lineHeight: 22,
  },
  botTurnWrap: {
    gap: SPACING.sm,
  },
  botRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  avatarWrap: {
    width: 30,
    height: 30,
    marginTop: 1,
  },
  botTextCol: {
    flex: 1,
  },
  answerText: {
    ...TYPOGRAPHY.body,
    fontFamily: FONT_FAMILIES.body,
    color: COLORS.black,
    lineHeight: 23,
  },
  errorAnswerText: {
    color: COLORS.textSecondary,
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    paddingLeft: 42,
    paddingTop: 2,
  },
  configRetryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginLeft: 42,
    backgroundColor: COLORS.tonalBlue,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  configRetryText: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
  },
  loadingRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    minHeight: 30,
  },
  loadingText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.body,
    color: COLORS.textMuted,
  },
  chipsOuter: {
    marginHorizontal: -SPACING.lg,
    marginTop: SPACING.sm,
  },
  chipsAfterAnswer: {
    marginHorizontal: -SPACING.lg,
    marginTop: 2,
  },
  chipsScroll: {
    paddingHorizontal: SPACING.lg,
    paddingLeft: SPACING.lg + 42,
    gap: SPACING.sm,
  },
  suggestionChip: {
    backgroundColor: COLORS.tonalBlue,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 8,
  },
  suggestionChipText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 13.5,
    color: COLORS.black,
  },
  composerWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    backgroundColor: COLORS.white,
  },
  composerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.hairlineStrong,
    borderRadius: RADII.md,
    paddingLeft: SPACING.md + 2,
    paddingRight: 8,
    minHeight: 48,
    backgroundColor: COLORS.white,
  },
  composerInput: {
    flex: 1,
    ...TYPOGRAPHY.body,
    fontFamily: FONT_FAMILIES.body,
    color: COLORS.black,
    paddingVertical: 10,
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: SPACING.xs,
  },
  sendBtnActive: {
    backgroundColor: COLORS.primaryAccent,
  },
  sendBtnDisabled: {
    backgroundColor: COLORS.tonalNeutral,
  },
  modalCard: {
    backgroundColor: COLORS.white,
    borderRadius: RADII.xl,
    padding: SPACING.xl,
    gap: SPACING.md,
    ...SHADOWS.elevated,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    ...TYPOGRAPHY.screenHeader,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 20,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.tonalBlue,
  },
  menuRowText: {
    ...TYPOGRAPHY.cardTitle,
    fontFamily: FONT_FAMILIES.body,
    color: COLORS.black,
  },
  modalHint: {
    ...TYPOGRAPHY.caption,
    fontFamily: FONT_FAMILIES.body,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  urlInput: {
    borderWidth: 1,
    borderColor: COLORS.hairlineStrong,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontFamily: FONT_FAMILIES.body,
    fontSize: 14,
    color: COLORS.black,
  },
  urlError: {
    ...TYPOGRAPHY.caption,
    color: COLORS.errorRed,
  },
  saveUrlBtn: {
    backgroundColor: COLORS.primaryAccent,
    borderRadius: RADII.full,
    paddingVertical: SPACING.md,
    alignItems: 'center',
  },
  saveUrlBtnText: {
    ...TYPOGRAPHY.primaryButton,
    fontFamily: FONT_FAMILIES.title,
    color: COLORS.black,
  },
});
