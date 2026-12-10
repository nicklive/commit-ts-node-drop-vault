import { useState } from 'react';
import { Paper, Select, SimpleGrid, Switch, TextInput } from '@mantine/core';
import { DatePickerInput, type DatesRangeValue } from '@mantine/dates';
import { CATEGORY_LABELS } from '../labels';

/** Layout only for now; values are sent to the API in the offer list step. */
export function OfferFilters() {
  const [range, setRange] = useState<DatesRangeValue<string>>([null, null]);

  return (
    <Paper withBorder p="md">
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} verticalSpacing="sm">
        <TextInput label="Search" placeholder="Offer name" />
        <Select label="Game" placeholder="All games" data={[]} clearable />
        <Select
          label="Category"
          placeholder="All categories"
          data={Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value, label }))}
          clearable
        />
        <DatePickerInput
          type="range"
          label="Opens between"
          placeholder="Any date"
          value={range}
          onChange={setRange}
          clearable
        />
      </SimpleGrid>
      <Switch mt="md" label="Live drops only" />
    </Paper>
  );
}
