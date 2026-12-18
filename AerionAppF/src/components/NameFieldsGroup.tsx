import React from 'react';
import {View} from 'react-native';
import {FormInput} from './FormInput';

export interface NameFieldsErrorMap {
  firstName?: string;
  middleName?: string;
  lastName?: string;
}

export interface NameFieldsGroupProps {
  firstName: string;
  middleName: string;
  lastName: string;
  onChangeFirstName: (value: string) => void;
  onChangeMiddleName: (value: string) => void;
  onChangeLastName: (value: string) => void;
  errors?: NameFieldsErrorMap;
  firstPlaceholder?: string;
  middlePlaceholder?: string;
  lastPlaceholder?: string;
  testIdPrefix?: string;
  editable?: boolean;
}

/**
 * Standard open-canvas 3-part name input:
 * First Name (required), Middle Name (optional), Last Name (optional).
 */
export function NameFieldsGroup({
  firstName,
  middleName,
  lastName,
  onChangeFirstName,
  onChangeMiddleName,
  onChangeLastName,
  errors,
  firstPlaceholder = 'e.g. Aarav',
  middlePlaceholder = 'Optional',
  lastPlaceholder = 'Optional',
  testIdPrefix = 'name',
  editable = true,
}: NameFieldsGroupProps) {
  return (
    <View>
      <FormInput
        label="First Name"
        placeholder={firstPlaceholder}
        value={firstName}
        editable={editable}
        onChangeText={onChangeFirstName}
        error={errors?.firstName}
        autoCapitalize="words"
        testID={`${testIdPrefix}-first-name`}
      />

      <FormInput
        label="Middle Name (Optional)"
        placeholder={middlePlaceholder}
        value={middleName}
        editable={editable}
        onChangeText={onChangeMiddleName}
        error={errors?.middleName}
        autoCapitalize="words"
        testID={`${testIdPrefix}-middle-name`}
      />

      <FormInput
        label="Last Name (Optional)"
        placeholder={lastPlaceholder}
        value={lastName}
        editable={editable}
        onChangeText={onChangeLastName}
        error={errors?.lastName}
        autoCapitalize="words"
        testID={`${testIdPrefix}-last-name`}
      />
    </View>
  );
}
