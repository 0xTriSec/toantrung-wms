import { Card, Col, Flex, Row, Typography } from 'antd';

export interface ReceiptStat {
  key: string;
  label: string;
  value: string;
  color: string;
}

interface ReceiptStatsProps {
  items: ReceiptStat[];
}

export default function ReceiptStats({ items }: ReceiptStatsProps) {
  return (
    <Card styles={{ body: { padding: 0 } }}>
      <Row>
        {items.map((item, index) => (
          <Col
            key={item.key}
            xs={24}
            sm={12}
            lg={6}
          >
            <div
              style={{
                padding: '18px',
                borderRight:
                  index < items.length - 1
                    ? '1px solid var(--border)'
                    : undefined,
              }}
            >
              <Flex align="center" gap={14}>
                <div
                  style={{
                    width: 4,
                    height: 28,
                    flexShrink: 0,
                    borderRadius: 4,
                    backgroundColor: item.color,
                  }}
                />

                <Typography.Text
                  type="secondary"
                  style={{ fontSize: 12 }}
                >
                  {item.label}
                </Typography.Text>

                <Typography.Text
                  strong
                  style={{
                    marginLeft: 'auto',
                    fontSize: 20,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.value}
                </Typography.Text>
              </Flex>
            </div>
          </Col>
        ))}
      </Row>
    </Card>
  );
}