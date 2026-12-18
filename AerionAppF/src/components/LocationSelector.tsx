import {ChevronDown, MapPin, X} from 'lucide-react-native';
import React, {useMemo, useState} from 'react';
import {
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  getCitiesForState,
  getCountries,
  getStatesForCountry,
} from '../data/locations';
import {COLORS, RADII, SHADOWS, SPACING, TYPOGRAPHY} from '../theme/theme';
import type {LocationData} from '../types/models';
import {AnimatedPressable} from './AnimatedPressable';
import {AnimatedPopupModal} from './TransitionModal';

type PickerField = 'country' | 'state' | 'city';

export interface LocationSelectorProps {
  value: LocationData;
  onChange: (next: LocationData) => void;
  titlePrefix?: string;
  compact?: boolean;
}

/**
 * Borderless tonal pill dropdown selectors for Country, State, and City.
 */
export function LocationSelector({
  value,
  onChange,
  compact = false,
}: LocationSelectorProps) {
  const [activeField, setActiveField] = useState<PickerField | null>(null);
  const [customEntry, setCustomEntry] = useState('');

  const options = useMemo(() => {
    if (activeField === 'country') {
      return getCountries();
    }
    if (activeField === 'state') {
      return getStatesForCountry(value.country);
    }
    if (activeField === 'city') {
      return getCitiesForState(value.country, value.state);
    }
    return [];
  }, [activeField, value.country, value.state]);

  const handleSelect = (selected: string) => {
    if (!activeField) {
      return;
    }
    if (activeField === 'country') {
      const nextStates = getStatesForCountry(selected);
      const nextState = nextStates[0] ?? '';
      const nextCities = nextState
        ? getCitiesForState(selected, nextState)
        : [];
      const nextCity = nextCities[0] ?? '';
      onChange({country: selected, state: nextState, city: nextCity});
    } else if (activeField === 'state') {
      const nextCities = getCitiesForState(value.country, selected);
      const nextCity = nextCities[0] ?? '';
      onChange({...value, state: selected, city: nextCity});
    } else {
      onChange({...value, city: selected});
    }
    setCustomEntry('');
    setActiveField(null);
  };

  const handleApplyCustom = () => {
    const trimmed = customEntry.trim();
    if (!trimmed || !activeField) {
      return;
    }
    if (activeField === 'country') {
      onChange({country: trimmed, state: '', city: ''});
    } else if (activeField === 'state') {
      onChange({...value, state: trimmed, city: ''});
    } else {
      onChange({...value, city: trimmed});
    }
    setCustomEntry('');
    setActiveField(null);
  };

  const renderField = (field: PickerField, label: string, current: string) => (
    <View style={[styles.fieldWrap, compact && styles.fieldWrapCompact]}>
      <Text style={styles.label}>{label}</Text>
      <AnimatedPressable
        onPress={() => {
          setCustomEntry('');
          setActiveField(field);
        }}
        transitionRole="popup"
        style={styles.dropdownButton}
        testID={`location-picker-${field}`}
        accessibilityRole="button"
        accessibilityLabel={`Select ${label}`}>
        <View style={styles.dropdownLeft}>
          <MapPin size={16} color={COLORS.textMuted} />
          <Text
            style={[
              styles.dropdownValue,
              !current && styles.dropdownPlaceholder,
            ]}
            numberOfLines={1}>
            {current || `Select ${label}`}
          </Text>
        </View>
        <ChevronDown size={18} color={COLORS.textSecondary} />
      </AnimatedPressable>
    </View>
  );

  const modalTitle =
    activeField === 'country'
      ? 'Select Country'
      : activeField === 'state'
        ? 'Select State'
        : 'Select City';

  return (
    <View>
      {renderField('country', 'Country', value.country)}
      {renderField('state', 'State', value.state)}
      {renderField('city', 'City', value.city)}

      <AnimatedPopupModal
        visible={activeField !== null}
        onRequestClose={() => setActiveField(null)}
        onBackdropPress={() => setActiveField(null)}>
        <View style={styles.modalCard}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{modalTitle}</Text>
            <AnimatedPressable
              onPress={() => setActiveField(null)}
              transitionRole="popup"
              style={styles.closeIconBtn}
              hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
              accessibilityRole="button"
              accessibilityLabel="Close selector">
              <X size={18} color={COLORS.black} />
            </AnimatedPressable>
          </View>

            <View style={styles.customRow}>
              <TextInput
                value={customEntry}
                onChangeText={setCustomEntry}
                placeholder={`Type custom ${activeField ?? 'value'}...`}
                placeholderTextColor={COLORS.textMuted}
                style={styles.customInput}
                returnKeyType="done"
                onSubmitEditing={handleApplyCustom}
              />
              {customEntry.trim() ? (
                <TouchableOpacity
                  onPress={handleApplyCustom}
                  style={styles.applyCustomBtn}>
                  <Text style={styles.applyCustomText}>Use</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <FlatList
              data={options}
              keyExtractor={item => item}
              style={styles.optionList}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  No preset entries available. Enter a custom name above.
                </Text>
              }
              renderItem={({item}) => {
                const isSelected =
                  (activeField === 'country' && item === value.country) ||
                  (activeField === 'state' && item === value.state) ||
                  (activeField === 'city' && item === value.city);
                return (
                  <TouchableOpacity
                    onPress={() => handleSelect(item)}
                    style={[
                      styles.optionItem,
                      isSelected && styles.optionItemSelected,
                    ]}>
                    <Text style={styles.optionText}>{item}</Text>
                  </TouchableOpacity>
                );
              }}
            />
        </View>
      </AnimatedPopupModal>
    </View>
  );
}

const styles = StyleSheet.create({
  fieldWrap: {
    marginBottom: SPACING.md,
  },
  fieldWrapCompact: {
    marginBottom: SPACING.sm,
  },
  label: {
    ...TYPOGRAPHY.label,
    color: COLORS.textSecondary,
    marginBottom: 6,
    marginLeft: 4,
  },
  dropdownButton: {
    minHeight: 50,
    borderRadius: RADII.md,
    backgroundColor: COLORS.tonalNeutral,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dropdownLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
    paddingRight: SPACING.sm,
  },
  dropdownValue: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
    flex: 1,
  },
  dropdownPlaceholder: {
    color: COLORS.textMuted,
  },
  modalCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: 'rgba(168, 207, 240, 0.45)',
    borderRadius: RADII.squircle,
    maxHeight: '72%',
    padding: SPACING.xl,
    ...SHADOWS.elevated,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.lg,
  },
  modalTitle: {
    ...TYPOGRAPHY.sectionTitle,
    fontSize: 20,
  },
  closeIconBtn: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    backgroundColor: COLORS.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.tonalNeutral,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.md,
  },
  customInput: {
    ...TYPOGRAPHY.body,
    flex: 1,
    minHeight: 46,
    color: COLORS.black,
  },
  applyCustomBtn: {
    backgroundColor: COLORS.primaryAccent,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
  },
  applyCustomText: {
    ...TYPOGRAPHY.label,
    color: COLORS.black,
  },
  optionList: {
    flexGrow: 0,
  },
  optionItem: {
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    marginBottom: 4,
  },
  optionItemSelected: {
    backgroundColor: COLORS.tonalBlue,
  },
  optionText: {
    ...TYPOGRAPHY.body,
    color: COLORS.black,
  },
  emptyText: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
    paddingVertical: SPACING.lg,
  },
});
