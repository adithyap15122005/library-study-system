"""Store students' own recall ratings by topic and revision card."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql


revision = "0006_revision_recall"
down_revision = "0005_study_compass"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "revision_recall",
        sa.Column("user_id", sa.Integer(), primary_key=True),
        sa.Column("topic_id", sa.Integer(), primary_key=True),
        sa.Column("card_key", mysql.CHAR(64, charset="ascii", collation="ascii_bin"), primary_key=True),
        sa.Column("rating", sa.String(8), nullable=False),
        sa.Column("reviewed_at", mysql.DATETIME(fsp=6), nullable=False),
        sa.CheckConstraint("rating IN ('again', 'known')", name=op.f("ck_revision_recall_rating")),
        sa.ForeignKeyConstraint(["user_id"], ["users.user_id"], name="fk_revision_recall_user_id_users",
                                ondelete="RESTRICT", onupdate="RESTRICT"),
        sa.ForeignKeyConstraint(["topic_id"], ["topics.topic_id"], name="fk_revision_recall_topic_id_topics",
                                ondelete="RESTRICT", onupdate="RESTRICT"),
        mysql_engine="InnoDB", mysql_charset="utf8mb4", mysql_collate="utf8mb4_0900_ai_ci",
    )
    op.create_index("ix_revision_recall_topic", "revision_recall", ["topic_id"])


def downgrade():
    op.drop_table("revision_recall")
