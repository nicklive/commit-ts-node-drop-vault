import { Button, Group, Paper, Select, SimpleGrid, Switch, TextInput } from '@mantine/core';
import { DatePickerInput, type DatesRangeValue } from '@mantine/dates';
import { CATEGORY_LABELS } from '../labels';

export interface FilterValues {
  search: string;
  game: string | null;
  category: string | null;
  /** Opening date range as `YYYY-MM-DD` strings (local days). */
  range: DatesRangeValue<string>;
  liveOnly: boolean;
}

export const EMPTY_FILTERS: FilterValues = {
  search: '',
  game: null,
  category: null,
  range: [null, null],
  liveOnly: false,
};

interface OfferFiltersProps {
  value: FilterValues;
  onChange: (value: FilterValues) => void;
  games: string[];
}

export function OfferFilters({ value, onChange, games }: OfferFiltersProps) {
  const set = <K extends keyof FilterValues>(key: K, v: FilterValues[K]) =>
    onChange({ ...value, [key]: v });
  const isEmpty = JSON.stringify(value) === JSON.stringify(EMPTY_FILTERS);

  return (
    <Paper withBorder p="md">
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} verticalSpacing="sm">
        <TextInput
          label="Search"
          placeholder="Offer name"
          value={value.search}
          onChange={(e) => set('search', e.currentTarget.value)}
        />
        <Select
          label="Game"
          placeholder="All games"
          data={games}
          value={value.game}
          onChange={(v) => set('game', v)}
          clearable
        />
        <Select
          label="Category"
          placeholder="All categories"
          data={Object.entries(CATEGORY_LABELS).map(([v, label]) => ({ value: v, label }))}
          value={value.category}
          onChange={(v) => set('category', v)}
          clearable
        />
        <DatePickerInput
          type="range"
          label="Opens between"
          placeholder="Any date"
          value={value.range}
          onChange={(v) => set('range', v)}
          allowSingleDateInRange
          clearable
        />
      </SimpleGrid>
      <Group mt="md" justify="space-between">
        <Switch
          label="Live drops only"
          checked={value.liveOnly}
          onChange={(e) => set('liveOnly', e.currentTarget.checked)}
        />
        <Button variant="subtle" size="xs" disabled={isEmpty} onClick={() => onChange(EMPTY_FILTERS)}>
          Clear filters
        </Button>
      </Group>
    </Paper>
  );
}
